import { z } from 'zod';

/**
 * Edit decision list for `video_assemble_edl` (TODO #33). Ported from the
 * btmusic prototype `scripts/assemble-edl.py`, keeping its model:
 *
 * - Everything is in SONG time: a segment is a range [a, b] of the master
 *   audio, and the output audio is those ranges joined in order.
 * - Each segment holds shots. A shot plays its clip from `start` until the
 *   next shot's start (or the segment end). The first shot starts at the
 *   segment start.
 * - A lip-synced clip stays in sync because its source in-point comes from
 *   `clip_song_start`, the song time its audio began at:
 *   src_in = start − clip_song_start.
 */

export const edlShotSchema = z.object({
  clip: z.string().min(1).describe('Video clip for this shot (path or URI).'),
  clip_song_start: z
    .number()
    .default(0)
    .describe(
      "Song time at which this clip's own timeline starts (for a lip-synced clip, where its audio began in the song). The shot plays the clip from start − clip_song_start.",
    ),
  start: z
    .number()
    .optional()
    .describe(
      'Song time this shot starts. Ignored for the first shot of a segment, which starts at the segment start; required for the others.',
    ),
  snap: z
    .union([z.boolean(), z.enum(['beat', 'kick', 'half'])])
    .optional()
    .describe(
      'Snap `start` to the beat grid: true / "beat" = nearest beat, "kick" = nearest downbeat (the bar position carrying the kick), "half" = nearest downbeat or mid-bar beat. Needs `beat_grid` (or `beats`, plus `kick_ref` for kick/half).',
    ),
  punch: z
    .number()
    .min(1)
    .default(1)
    .describe('Static punch-in zoom: 1 = full frame, 1.2 = 20% closer.'),
  fx: z
    .number()
    .min(0)
    .max(1)
    .default(0.5)
    .describe('Punch-in centre, as a fraction of the width.'),
  fy: z
    .number()
    .min(0)
    .max(1)
    .default(0.5)
    .describe('Punch-in centre, as a fraction of the height.'),
  in: z
    .string()
    .default('cut')
    .describe(
      'Transition INTO this shot: "cut", "flash" (a flash decaying from the cut), "dissolve" (1 s crossfade centred on the cut), "dip" (1 s through black), or the name of an entry in `fx` (an element composited so its peak lands on the cut, a sweep, or a dissolve/dip with its own dur, align or color).',
    ),
});

/**
 * A colour as ffmpeg's color syntax takes it ("black", "#ffd9a0",
 * "0xffd9a0"). Restricted so it can be spliced into a filter graph.
 */
const colorSchema = z.string().regex(/^[A-Za-z0-9#.]+$/, 'a colour name, #RRGGBB or 0xRRGGBB');

/**
 * An element composited over a cut (fire, smoke, a raven wing): a video
 * whose `peak` moment lands on the cut. From the prototype, including the
 * fixes it found: blends run in RGB (YUV blending tints everything green),
 * `multiply` is see-through on a dark element (use `matte_dark`), and a
 * studio-lit element needs a `grade` to sit in a night plate.
 */
export const edlFxSchema = z.object({
  type: z
    .enum(['overlay', 'sweep', 'dissolve', 'dip'])
    .default('overlay')
    .describe(
      '"overlay": a video element composited over the cut (the fields below up to tail). "sweep": a still image (a dark element on white, e.g. a raven wing) crossing the frame left to right, the next shot revealed behind its centre line (src, dur, align, scale, margin_px, hflip, blur, lo, hi, grade). "dissolve": a crossfade, both shots playing in song sync through it (dur, align). "dip": fade the outgoing shot to a colour and the incoming one up from it, the colour full on the cut (dur, color).',
    ),
  src: z
    .string()
    .min(1)
    .optional()
    .describe(
      'The element: a video for an overlay, an image for a sweep (path or URI). Required for those two.',
    ),
  peak: z
    .number()
    .min(0)
    .optional()
    .describe(
      'Overlay (required): seconds into the element where it is fullest (thickest smoke, wings spread). Lands on the cut.',
    ),
  max_lead: z
    .number()
    .positive()
    .optional()
    .describe(
      'At most this many seconds of the element before the cut (stops fire appearing seconds early over the previous shot).',
    ),
  mode: z
    .enum([
      'screen',
      'lighten',
      'addition',
      'multiply',
      'darken',
      'overlay',
      'softlight',
      'matte_dark',
      'matte_light',
    ])
    .default('screen')
    .describe(
      'How the element combines with the picture. "screen" for light elements shot on black (fire, sparks). "matte_light": opaque, alpha from luma, for grey elements on black that screen leaves too thin (smoke). "matte_dark": opaque, alpha from inverted luma, for dark elements on white (a raven). Other values are ffmpeg blend modes; "multiply" is see-through on dark elements.',
    ),
  zoom: z
    .number()
    .min(1)
    .default(1)
    .describe('Crop into the element (it often fills only part of its frame).'),
  cx: z.number().min(0).max(1).default(0.5).describe('Zoom centre, fraction of the width.'),
  cy: z.number().min(0).max(1).default(0.5).describe('Zoom centre, fraction of the height.'),
  lo: z
    .number()
    .min(0)
    .max(255)
    .default(40)
    .describe(
      'Matte modes and sweep: luma at or below this is fully transparent (matte_light) or opaque (matte_dark, sweep).',
    ),
  hi: z
    .number()
    .min(0)
    .max(255)
    .default(170)
    .describe('Matte modes and sweep: the other end of the luma ramp.'),
  grade: z
    .string()
    .optional()
    .describe(
      'ffmpeg filters applied to the element\'s colour before compositing, e.g. "colorchannelmixer=rr=0.8:gg=0.84:bb=0.92" to darken and cool a studio-lit element for a night plate.',
    ),
  post_speed: z
    .number()
    .positive()
    .default(1)
    .describe(
      'Play the element this much faster after its peak (2 = twice as fast), e.g. a raven that must clear the frame.',
    ),
  tail: z
    .number()
    .positive()
    .optional()
    .describe(
      'End the element this many output seconds after its peak, fading out over the last 0.25 s.',
    ),
  dur: z
    .number()
    .positive()
    .optional()
    .describe(
      'Sweep, dissolve and dip: seconds the transition takes (sweep 0.4, others 1 by default). Both shots keep playing in song sync through a sweep or dissolve, so the outgoing clip needs that much footage past the cut and the incoming clip before it (half each when centred).',
    ),
  align: z
    .enum(['center', 'end', 'start'])
    .default('center')
    .describe(
      'Sweep and dissolve: where the window sits on the cut. "center" straddles it; "end" finishes on it (the incoming shot is full on the beat); "start" begins on it.',
    ),
  color: colorSchema.default('black').describe('Dip: the colour passed through.'),
  scale: z
    .number()
    .positive()
    .default(1.3)
    .describe('Sweep: element height as a multiple of the frame height.'),
  margin_px: z
    .number()
    .min(0)
    .default(450)
    .describe(
      "Sweep: the element's centre travels from this many pixels left of the frame to this many right of it. At least half the element's width keeps it fully off-frame at both ends.",
    ),
  hflip: z
    .boolean()
    .default(false)
    .describe(
      "Sweep: mirror the element. A wing's leading edge must face the direction of travel (rightward), or it reads as flying backward.",
    ),
  blur: z
    .number()
    .int()
    .min(0)
    .default(0)
    .describe('Sweep: horizontal motion blur, in pixels (avgblur radius).'),
});

export const edlFadeSchema = z.object({
  dur: z.number().positive().describe('Seconds.'),
  color: colorSchema.default('black'),
  audio: z
    .boolean()
    .default(false)
    .describe('Fade the audio too (off by default: the master usually starts and ends itself).'),
});

export const edlSegmentSchema = z.object({
  song: z
    .tuple([z.number().min(0), z.number().positive()])
    .describe('[start, end] of this segment in song seconds.'),
  shots: z.array(edlShotSchema).min(1),
});

export const edlSchema = z.object({
  audio: z.string().min(1).describe('The master audio (song). Output audio is cut from it.'),
  width: z.number().int().positive().default(1920),
  height: z.number().int().positive().default(1080),
  fps: z.number().positive().default(24),
  beat_grid: z
    .string()
    .optional()
    .describe(
      'JSON written by audio_beat_grid. Supplies beats, kick_ref, beat_offset (its offset_s) and beats_per_bar; any of those set here overrides it.',
    ),
  beats: z
    .union([z.array(z.number()), z.string()])
    .optional()
    .describe('Beat times in song seconds, or a JSON file holding that array.'),
  kick_ref: z
    .number()
    .optional()
    .describe(
      'A song time on a downbeat (a beat carrying the kick). Needed for "kick" and "half" snaps.',
    ),
  beat_offset: z
    .number()
    .optional()
    .describe(
      'Seconds added to every beat before snapping, to move the grid onto the felt hit (audio_beat_grid offset_s, usually a few hundredths negative).',
    ),
  beats_per_bar: z.number().int().min(2).max(12).optional(),
  flash: z
    .object({
      strength: z.number().positive().max(1).default(0.75),
      duration: z.number().positive().default(0.25),
      color: colorSchema
        .optional()
        .describe(
          'Tint the flash: this colour is added, scaled by strength, e.g. "#ffd9a0" for a warm lamp bloom. Unset: a plain brightness lift.',
        ),
    })
    .prefault({})
    .describe('The "flash" transition: peak brightness added and decay time in seconds.'),
  fx: z
    .record(z.string(), edlFxSchema)
    .default({})
    .describe(
      'Named transitions a shot can use as its `in`. An entry named "dissolve" or "dip" replaces the built-in default.',
    ),
  fade_in: edlFadeSchema
    .optional()
    .describe('Fade the start of the video up from a colour (black by default).'),
  fade_out: edlFadeSchema
    .optional()
    .describe('Fade the end of the video out to a colour (black by default).'),
  crf: z.number().int().min(0).max(51).default(18),
  preset: z.string().default('medium'),
  segments: z.array(edlSegmentSchema).min(1),
});

export type Edl = z.infer<typeof edlSchema>;
export type EdlShot = z.infer<typeof edlShotSchema>;
export type EdlFx = z.infer<typeof edlFxSchema>;
export type EdlFade = z.infer<typeof edlFadeSchema>;
export type EdlInput = z.input<typeof edlSchema>;

/** Parameters for the video_assemble_edl tool */
export interface VideoAssembleEdlParams {
  edl?: Record<string, unknown>;
  edl_path?: string;
  output: string;
}

export const videoAssembleEdlSchema = z.object({
  edl: z
    .record(z.string(), z.unknown())
    .optional()
    .describe(
      'The edit decision list, inline. Shape: {audio, width?, height?, fps?, beat_grid?, beats?, kick_ref?, beat_offset?, beats_per_bar?, flash?: {strength?, duration?, color?}, fx?: {name: {type?: "overlay", src, peak, max_lead?, mode?, zoom?, cx?, cy?, lo?, hi?, grade?, post_speed?, tail?} | {type: "sweep", src (image), dur?, align?, scale?, margin_px?, hflip?, blur?, lo?, hi?, grade?} | {type: "dissolve", dur?, align?} | {type: "dip", dur?, color?}}, fade_in?: {dur, color?, audio?}, fade_out?: {dur, color?, audio?}, crf?, preset?, segments: [{song: [a, b], shots: [{clip, clip_song_start?, start?, snap?, punch?, fx?, fy?, in?}]}]}. A shot\'s `in` is "cut", "flash", "dissolve", "dip" or an fx name. Relative paths resolve against the working directory.',
    ),
  edl_path: z
    .string()
    .optional()
    .describe(
      "A JSON file holding the edit decision list, instead of `edl`. Relative paths inside it resolve against the file's folder.",
    ),
  output: z.string().describe('Path for the rendered video (H.264 + AAC MP4).'),
});
