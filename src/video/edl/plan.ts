import { type Edl, type EdlFx, edlFxSchema } from './schema.js';

/**
 * Planning and filter-graph construction for `video_assemble_edl`. Pure:
 * clip durations and the beat grid come in through the context, so all of
 * it is unit-testable without ffmpeg.
 */

/** The beat grid used for snapping, already resolved from the EDL. */
export interface BeatSource {
  /** Beat times in song seconds, before `offset`. */
  beats: number[];
  kickRef?: number;
  /** Added to every beat (and kickRef) before snapping. */
  offset: number;
  beatsPerBar: number;
}

export type SnapMode = boolean | 'beat' | 'kick' | 'half';

/**
 * Nearest beat to t. "kick" keeps only downbeats (every beatsPerBar-th beat
 * counted from the one nearest kickRef); "half" adds the mid-bar beat. On
 * btmusic "Thought and Memory" the felt hit was a once-per-bar kick, and
 * snapping to any beat put half the cuts a beat early.
 */
export function snapTime(t: number, grid: BeatSource, mode: SnapMode): number {
  const beats = grid.beats.map((b) => b + grid.offset);
  if (beats.length === 0) throw new Error('no beats to snap to');
  let candidates = beats;
  if (mode === 'kick' || mode === 'half') {
    if (grid.kickRef === undefined) throw new Error(`snap "${mode}" needs kick_ref`);
    const ref = grid.kickRef + grid.offset;
    let i0 = 0;
    for (let i = 1; i < beats.length; i++) {
      if (Math.abs(beats[i] - ref) < Math.abs(beats[i0] - ref)) i0 = i;
    }
    const bpb = grid.beatsPerBar;
    const step = mode === 'kick' || bpb % 2 ? bpb : bpb / 2;
    candidates = beats.filter((_, i) => (((i - i0) % step) + step) % step === 0);
  }
  let best = candidates[0];
  for (const b of candidates) if (Math.abs(b - t) < Math.abs(best - t)) best = b;
  return best;
}

export interface PlannedShot {
  segment: number;
  index: number;
  clip: string;
  /** Song time the shot starts, after snapping. */
  songStart: number;
  /** The EDL's start when snapping moved it. */
  requestedStart?: number;
  /** First output frame and frame count. */
  outFrame: number;
  frames: number;
  /** First frame of the clip, on the output frame grid. */
  srcFrame: number;
  punch: number;
  fx: number;
  fy: number;
  transition: string;
}

/**
 * An element placed over a cut. Times follow the prototype: element time
 * `elIn` appears at output time `delay`, so the element's peak lands on
 * the cut, starting no earlier than `max_lead` before it.
 */
export interface PlannedEffect {
  name: string;
  /** Output frame of the cut. */
  outFrame: number;
  fx: EdlFx;
  /** Element seconds skipped at its start. */
  elIn: number;
  /** Output seconds before the element appears. */
  delay: number;
  /** Seconds from the element's first shown frame to its peak. */
  toPeak: number;
  /** For a sweep or dissolve: the window, with both shots re-timed to cover it. */
  window?: PlannedWindow;
}

/**
 * A sweep's or dissolve's window: `frames` output frames from `startFrame`,
 * placed on the cut by `align`. `from` and `to` are the outgoing and
 * incoming shots re-timed to the window, so both keep playing in song sync
 * through it. Their source frames count on from the shots' own, so the
 * window's first frame is the outgoing shot's frame exactly and its last is
 * the incoming shot's.
 */
export interface PlannedWindow {
  startFrame: number;
  frames: number;
  from: PlannedShot;
  to: PlannedShot;
}

/**
 * A solid colour composited over the picture with a ramped opacity: a dip
 * (up to full on the cut frame, then down), the opening fade (full on the
 * first frame, down) or the closing one (up to full on the last frame).
 */
export interface PlannedLayer {
  kind: 'dip' | 'fade_in' | 'fade_out';
  startFrame: number;
  frames: number;
  color: string;
}

export interface EdlPlan {
  width: number;
  height: number;
  fps: number;
  shots: PlannedShot[];
  segments: Array<[number, number]>;
  totalFrames: number;
  flash: { strength: number; duration: number; color?: string };
  effects: PlannedEffect[];
  /** Dips in cut order, then the fades. Composited last, over everything. */
  layers: PlannedLayer[];
  /** Audio fade lengths in seconds, when fade_in / fade_out ask for them. */
  audioFade: { in?: number; out?: number };
}

export interface PlanContext {
  /** Clip length in seconds, or undefined if it could not be probed. */
  clipDuration: (clip: string) => number | undefined;
  audioDuration?: number;
  grid?: BeatSource;
}

const BUILT_IN_TRANSITIONS = new Set(['cut', 'flash']);

/** Shot `in` names that work without an fx entry; an entry of the same name replaces them. */
const BUILT_IN_FX: Record<string, EdlFx> = {
  dissolve: edlFxSchema.parse({ type: 'dissolve' }),
  dip: edlFxSchema.parse({ type: 'dip' }),
};

/** A transition's length in seconds: its own `dur`, else 0.4 for a sweep and 1 otherwise. */
export function fxDur(fx: EdlFx): number {
  return fx.dur ?? (fx.type === 'sweep' ? 0.4 : 1);
}

/** A grade is spliced into the graph, so it must stay one filter chain. */
const GRADE_FORBIDDEN = /[;[\]]/;
/** A sweep's element is a still, looped by the image demuxer. */
const STILL_IMAGE = /\.(png|jpe?g|webp|bmp|tiff?)$/i;
const fmt = (t: number): string => t.toFixed(3);

/**
 * The window of a sweep or dissolve into `to`, or the problem with it. The
 * window is `dur` placed on the cut by `align` (centred as the prototype
 * rounded it). It must stay inside the segment and inside the two shots it
 * joins (a longer one would cover the shot before or after them); the
 * outgoing clip must run to its end and the incoming clip must already have
 * started at its beginning.
 */
function planWindow(
  fx: EdlFx,
  from: PlannedShot,
  to: PlannedShot,
  where: {
    segFirstFrame: number;
    segEndFrame: number;
    fps: number;
    ctx: PlanContext;
    label: string;
  },
): PlannedWindow | string {
  const { fps, ctx, label } = where;
  const dur = fxDur(fx);
  const frames = Math.round(dur * fps);
  const startFrame =
    fx.align === 'end'
      ? to.outFrame - frames
      : fx.align === 'start'
        ? to.outFrame
        : Math.round(to.outFrame - (dur * fps) / 2);
  const span = `${dur}s ${fx.type} window (output ${fmt(startFrame / fps)} to ${fmt((startFrame + frames) / fps)}s)`;
  if (startFrame < where.segFirstFrame || startFrame + frames > where.segEndFrame) {
    return `${label}: the ${span} runs outside its segment; shorten dur.`;
  }
  if (startFrame < from.outFrame) {
    return `${label}: the ${span} starts before the previous shot does (${fmt(from.outFrame / fps)}s); shorten dur or lengthen that shot.`;
  }
  if (startFrame + frames > to.outFrame + to.frames) {
    return `${label}: the ${span} runs past the end of this shot (${fmt((to.outFrame + to.frames) / fps)}s); shorten dur or lengthen the shot.`;
  }
  const retime = (shot: PlannedShot): PlannedShot => ({
    ...shot,
    outFrame: startFrame,
    frames,
    srcFrame: shot.srcFrame + (startFrame - shot.outFrame),
  });
  const a = retime(from);
  const b = retime(to);
  if (b.srcFrame < 0) {
    return `${label}: the ${fx.type} starts ${fmt(-b.srcFrame / fps)}s before ${to.clip} begins; shorten dur or start the clip earlier.`;
  }
  const fromLen = ctx.clipDuration(from.clip);
  const needed = (a.srcFrame + frames) / fps;
  if (fromLen !== undefined && needed > fromLen + 0.5 / fps) {
    return `${label}: the ${fx.type} plays ${from.clip} up to ${fmt(needed)}s, but it is ${fmt(fromLen)}s long; shorten dur.`;
  }
  return { startFrame, frames, from: a, to: b };
}

/**
 * Lay the EDL out on the output frame grid. Shot boundaries are rounded to
 * frames from the ABSOLUTE output timeline, so rounding never accumulates:
 * the prototype's time-based trims drifted ~0.2 s over 8 shots and slipped
 * lip-sync. Returns every problem found rather than stopping at the first.
 */
export function planEdl(edl: Edl, ctx: PlanContext): { plan: EdlPlan; errors: string[] } {
  const errors: string[] = [];
  const fps = edl.fps;
  const shots: PlannedShot[] = [];
  const effects: PlannedEffect[] = [];
  let outT = 0;

  const fxNames = Object.keys(edl.fx);
  const fxFor = (name: string): EdlFx | undefined => edl.fx[name] ?? BUILT_IN_FX[name];
  for (const [name, fx] of Object.entries(edl.fx)) {
    const dur = fxDur(fx);
    if ((fx.type === 'overlay' || fx.type === 'sweep') && fx.src === undefined) {
      errors.push(`fx "${name}": a${fx.type === 'overlay' ? 'n' : ''} ${fx.type} needs a src.`);
    }
    if (fx.type === 'sweep') {
      if (fx.src !== undefined && !STILL_IMAGE.test(fx.src)) {
        errors.push(
          `fx "${name}": a sweep's src must be a still image (png, jpg, webp, bmp or tif), not ${fx.src}.`,
        );
      }
    } else if (fx.type === 'overlay' && fx.peak === undefined) {
      errors.push(
        `fx "${name}": an overlay needs a peak (the element second that lands on the cut).`,
      );
    }
    if ((fx.type === 'sweep' || fx.type === 'dissolve') && Math.round(dur * fps) < 2) {
      errors.push(`fx "${name}": dur ${dur}s is under two frames at ${fps} fps.`);
    }
    if (fx.type === 'dip' && Math.round((dur * fps) / 2) < 1) {
      errors.push(`fx "${name}": dur ${dur}s is under two frames at ${fps} fps.`);
    }
    if (fx.grade && GRADE_FORBIDDEN.test(fx.grade)) {
      errors.push(`fx "${name}": grade must be a plain filter chain (no ";", "[" or "]").`);
    }
    if (fx.hi <= fx.lo) errors.push(`fx "${name}": hi (${fx.hi}) must be above lo (${fx.lo}).`);
    const len =
      fx.type === 'overlay' && fx.src !== undefined ? ctx.clipDuration(fx.src) : undefined;
    if (len !== undefined && fx.peak !== undefined && fx.peak > len) {
      errors.push(`fx "${name}": peak ${fx.peak}s is past the end of ${fx.src} (${fmt(len)}s).`);
    }
  }
  const layers: PlannedLayer[] = [];
  // End frame of the last sweep, dissolve or dip, so the next cannot overlap it.
  let lastWindowEnd = -Infinity;
  const overlaps = (label: string, type: string, start: number, frames: number): boolean => {
    if (start >= lastWindowEnd) {
      lastWindowEnd = start + frames;
      return false;
    }
    errors.push(
      `${label}: the ${type} (output ${fmt(start / fps)} to ${fmt((start + frames) / fps)}s) overlaps the previous transition, which ends at ${fmt(lastWindowEnd / fps)}s; shorten one or lengthen the shot between.`,
    );
    return true;
  };

  edl.segments.forEach((seg, si) => {
    const [a, b] = seg.song;
    const where = `segment ${si}`;
    if (b <= a) {
      errors.push(`${where}: song range [${a}, ${b}] is empty.`);
      return;
    }
    if (ctx.audioDuration !== undefined && b > ctx.audioDuration + 0.01) {
      errors.push(
        `${where}: ends at ${b}s, past the end of the audio (${fmt(ctx.audioDuration)}s).`,
      );
    }

    // The segment's output frames, which a sweep's window must stay inside.
    const segFirstFrame = Math.round(outT * fps);
    const segEndFrame = Math.round((outT + b - a) * fps);
    const starts: number[] = [];
    seg.shots.forEach((sh, k) => {
      if (k === 0) {
        starts.push(a);
        return;
      }
      if (sh.start === undefined) {
        errors.push(`${where} shot ${k}: needs a start (only a segment's first shot may omit it).`);
        starts.push(NaN);
        return;
      }
      let t = sh.start;
      if (sh.snap) {
        if (!ctx.grid) {
          errors.push(`${where} shot ${k}: snap needs beat_grid or beats in the EDL.`);
        } else {
          try {
            t = snapTime(t, ctx.grid, sh.snap);
          } catch (err) {
            errors.push(`${where} shot ${k}: ${(err as Error).message}.`);
          }
        }
      }
      starts.push(t);
    });

    seg.shots.forEach((sh, k) => {
      const label = `${where} shot ${k} (${sh.clip})`;
      const s0 = starts[k];
      const s1 = k + 1 < seg.shots.length ? starts[k + 1] : b;
      const isFx = !BUILT_IN_TRANSITIONS.has(sh.in);
      const fx = isFx ? fxFor(sh.in) : undefined;
      if (isFx && !fx) {
        errors.push(
          `${label}: unknown transition "${sh.in}" (use "cut", "flash", "dissolve", "dip"${fxNames.length ? ` or an fx: ${fxNames.join(', ')}` : ' or define it under fx'}).`,
        );
      }
      if (Number.isNaN(s0)) return;
      const srcIn = s0 - sh.clip_song_start;
      if (srcIn < -0.5 / fps) {
        errors.push(
          `${label}: starts ${fmt(-srcIn)}s before its clip begins (start ${fmt(s0)}, clip_song_start ${sh.clip_song_start}).`,
        );
      }
      if (k > 0 && (s0 < a || s0 >= b)) {
        errors.push(`${label}: starts at ${fmt(s0)}, outside its segment [${a}, ${b}].`);
      }
      // The next shot's start is unknown (already reported): nothing more to place.
      if (Number.isNaN(s1)) return;
      const dur = s1 - s0;
      const f0 = Math.round(outT * fps);
      const f1 = Math.round((outT + dur) * fps);
      if (f1 - f0 <= 0) {
        errors.push(
          `${label}: lasts ${fmt(dur)}s (${fmt(s0)} to ${fmt(s1)}), under one frame. Check the shot order and snapping.`,
        );
      }
      const srcFrame = Math.max(0, Math.round(srcIn * fps));
      const clipLen = ctx.clipDuration(sh.clip);
      const needed = (srcFrame + Math.max(0, f1 - f0)) / fps;
      if (clipLen !== undefined && needed > clipLen + 0.5 / fps) {
        errors.push(
          `${label}: needs the clip up to ${fmt(needed)}s, but it is ${fmt(clipLen)}s long.`,
        );
      }
      const shot: PlannedShot = {
        segment: si,
        index: k,
        clip: sh.clip,
        songStart: s0,
        ...(sh.start !== undefined && k > 0 && s0 !== sh.start ? { requestedStart: sh.start } : {}),
        outFrame: f0,
        frames: Math.max(0, f1 - f0),
        srcFrame,
        punch: sh.punch,
        fx: sh.fx,
        fy: sh.fy,
        transition: sh.in,
      };
      shots.push(shot);
      const prev = shots.at(-2);
      if (fx?.type === 'sweep' || fx?.type === 'dissolve') {
        if (k === 0 || prev?.segment !== si || prev.index !== k - 1) {
          errors.push(
            `${label}: a ${fx.type} ${fx.type === 'sweep' ? 'wipes' : 'blends'} from the previous shot in the same segment (across a segment boundary the audio jumps).`,
          );
        } else {
          const window = planWindow(fx, prev, shot, {
            segFirstFrame,
            segEndFrame,
            fps,
            ctx,
            label,
          });
          if (typeof window === 'string') errors.push(window);
          else if (!overlaps(label, fx.type, window.startFrame, window.frames)) {
            effects.push({ name: sh.in, outFrame: f0, fx, elIn: 0, delay: 0, toPeak: 0, window });
          }
        }
      } else if (fx?.type === 'dip') {
        // Down to the colour over the outgoing shot, full on the cut frame,
        // back up over the incoming one. No overlap, so no handles needed and
        // a segment boundary is fine.
        const half = Math.round((fxDur(fx) * fps) / 2);
        const startFrame = f0 - half;
        if (!prev) {
          errors.push(`${label}: a dip needs a shot before it; to open on a fade use fade_in.`);
        } else if (startFrame < prev.outFrame || half > shot.frames) {
          errors.push(
            `${label}: the ${fxDur(fx)}s dip (output ${fmt(startFrame / fps)} to ${fmt((f0 + half) / fps)}s) is longer than the shots either side of the cut allow; shorten dur.`,
          );
        } else if (!overlaps(label, 'dip', startFrame, 2 * half)) {
          layers.push({ kind: 'dip', startFrame, frames: 2 * half, color: fx.color });
        }
      } else if (fx?.type === 'overlay' && fx.peak !== undefined) {
        const t = f0 / fps;
        const elIn = Math.max(0, fx.peak - t, fx.peak - (fx.max_lead ?? Infinity));
        effects.push({
          name: sh.in,
          outFrame: f0,
          fx,
          elIn,
          delay: t - (fx.peak - elIn),
          toPeak: fx.peak - elIn,
        });
      }
      outT += dur;
    });
  });

  const totalFrames = Math.round(outT * fps);
  const audioFade: EdlPlan['audioFade'] = {};
  for (const kind of ['fade_in', 'fade_out'] as const) {
    const fade = edl[kind];
    if (!fade) continue;
    const frames = Math.round(fade.dur * fps);
    if (frames < 1 || frames > totalFrames) {
      errors.push(
        `${kind}: ${fade.dur}s must be between one frame and the whole video (${fmt(totalFrames / fps)}s).`,
      );
      continue;
    }
    layers.push({
      kind,
      startFrame: kind === 'fade_in' ? 0 : totalFrames - frames,
      frames,
      color: fade.color,
    });
    if (fade.audio) audioFade[kind === 'fade_in' ? 'in' : 'out'] = fade.dur;
  }

  return {
    plan: {
      width: edl.width,
      height: edl.height,
      fps,
      shots,
      segments: edl.segments.map((s) => s.song),
      totalFrames,
      flash: edl.flash,
      effects,
      layers,
      audioFade,
    },
    errors,
  };
}

export interface GraphInput {
  /** Options placed before this input's -i. */
  options: string[];
  path: string;
}

export interface FilterGraph {
  inputs: GraphInput[];
  filter: string;
  video: string;
  audio: string;
}

/**
 * Crop for a static punch-in, in pixels of the W×H frame: a (W/z)×(H/z)
 * window centred on (fx, fy), clamped inside the frame, then scaled back up.
 */
export function punchCrop(
  plan: Pick<EdlPlan, 'width' | 'height'>,
  shot: Pick<PlannedShot, 'punch' | 'fx' | 'fy'>,
): string {
  if (shot.punch === 1) return '';
  const { width: W, height: H } = plan;
  // Rounded the way ffmpeg's crop evaluates the prototype's expressions
  // (size truncated, position rounded), so a render is frame-identical to it.
  const w = W / shot.punch;
  const h = H / shot.punch;
  const x = Math.round(Math.min(Math.max(0, shot.fx * W - w / 2), W - w));
  const y = Math.round(Math.min(Math.max(0, shot.fy * H - h / 2), H - h));
  return `crop=${Math.floor(w)}:${Math.floor(h)}:${x}:${y},scale=${W}:${H},`;
}

/**
 * Every shot is tagged BT.709 limited range (metadata only, no pixel change).
 * Generated clips arrive mixed: Kling tags bt709/tv, Omni and Veo leave it
 * unset. ffmpeg 7+ converts where differently tagged frames meet, so in a
 * batched render a whole batch was colour-converted in the join because its
 * first clip was tagged. One tag set for all keeps every pass identical.
 */
const COLOR_TAGS = 'setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709';

/** Seconds of clip decoded before a shot's in-point, so the frame-rate conversion settles. */
const SEEK_MARGIN_SECONDS = 1;

/**
 * Most shots rendered in one ffmpeg pass. Each shot is its own input (see
 * shotChains), and every open input holds a decoder: a 120-shot 1080p test
 * peaked at 4 GB. Longer EDLs render in batches of this many shots to
 * lossless intermediates, then a join pass (that test then peaked at 1.8 GB).
 * `ARTIFICER_EDL_SHOTS_PER_PASS` overrides it (lower on a small machine).
 */
export const MAX_SHOTS_PER_PASS = 24;

export function shotsPerPass(): number {
  const n = Number(process.env['ARTIFICER_EDL_SHOTS_PER_PASS']);
  return Number.isInteger(n) && n >= 1 ? n : MAX_SHOTS_PER_PASS;
}

/** The 10 ms-faded song ranges, joined: input `audioInput`, output [aout]. */
function audioChain(plan: EdlPlan, audioInput: number): string[] {
  const filters: string[] = [];
  const n = plan.segments.length;
  if (n > 1) {
    filters.push(`[${audioInput}:a]asplit=${n}${plan.segments.map((_, i) => `[as${i}]`).join('')}`);
  }
  plan.segments.forEach(([a, b], i) => {
    const src = n > 1 ? `[as${i}]` : `[${audioInput}:a]`;
    // 10 ms fades so a splice between song sections does not click.
    filters.push(
      `${src}atrim=start=${a.toFixed(4)}:end=${b.toFixed(4)},asetpts=PTS-STARTPTS,` +
        `afade=t=in:d=0.01,afade=t=out:st=${Math.max(0, b - a - 0.01).toFixed(4)}:d=0.01[a${i}]`,
    );
  });
  const { in: fadeIn, out: fadeOut } = plan.audioFade;
  const total = plan.segments.reduce((sum, [a, b]) => sum + b - a, 0);
  const fades = [
    ...(fadeIn ? [`afade=t=in:d=${fadeIn.toFixed(4)}`] : []),
    ...(fadeOut
      ? [`afade=t=out:st=${Math.max(0, total - fadeOut).toFixed(4)}:d=${fadeOut.toFixed(4)}`]
      : []),
  ];
  filters.push(
    `${plan.segments.map((_, i) => `[a${i}]`).join('')}concat=n=${n}:v=0:a=1${fades.length ? `,${fades.join(',')}` : ''}[aout]`,
  );
  return filters;
}

/**
 * One input per shot, seeked to just before its in-point, trimmed to its
 * frames on the output grid, scaled, cropped and punched in, then joined into
 * `out`. Opening a clip once and `split`ting it would queue every decoded
 * frame of the later shots in memory while concat plays the earlier ones.
 */
function shotChains(
  plan: EdlPlan,
  shots: PlannedShot[],
  clipPath: (clip: string) => string,
  firstInput: number,
  out: string,
): { inputs: GraphInput[]; filters: string[] } {
  const inputs: GraphInput[] = [];
  const filters: string[] = [];
  shots.forEach((shot, n) => {
    const chain = shotChain(plan, shot, clipPath, firstInput + n);
    inputs.push(chain.input);
    filters.push(`${chain.filter}[v${n}]`);
  });
  // concat's output timestamps are microseconds, and k/fps rounds below the
  // exact grid on some frames (k/30 s is 33333.33 µs a frame). Two-input
  // filters pair the main frame with the latest secondary frame at or
  // before it, so a layer on the exact 1/fps grid came out a frame late on
  // those frames. fps= puts every frame back on the grid (each is within a
  // microsecond, so nothing is dropped or doubled).
  filters.push(
    `${shots.map((_, n) => `[v${n}]`).join('')}concat=n=${shots.length}:v=1:a=0,fps=${plan.fps}${out}`,
  );
  return { inputs, filters };
}

/** One shot's input and its filter chain (unlabelled output, yuv420p). */
function shotChain(
  plan: EdlPlan,
  shot: PlannedShot,
  clipPath: (clip: string) => string,
  inputIndex: number,
): { input: GraphInput; filter: string } {
  const { width: W, height: H, fps } = plan;
  const seekFrames = Math.max(0, shot.srcFrame - Math.round(fps * SEEK_MARGIN_SECONDS));
  // Two decoder threads per input keeps many open inputs affordable.
  const options = ['-threads', '2'];
  // Seeking to a whole output frame keeps the fps filter's grid on the
  // unseeked one: output slot k after the seek is slot seekFrames + k.
  if (seekFrames > 0) options.push('-ss', (seekFrames / fps).toFixed(6));
  // Trim by PTS, not start_frame. The fps filter's output timebase is
  // 1/fps, so output slot k has pts k exactly. After a seek it can start
  // emitting at slot 1 instead of 0 (a 25 fps source whose frame just
  // before the seek point was dropped), and start_frame counts emitted
  // frames: that put every seeked shot a frame off in the parity test
  // against the prototype. Seconds-based start/end round at half a frame.
  const sf = shot.srcFrame - seekFrames;
  return {
    input: { options, path: clipPath(shot.clip) },
    filter:
      `[${inputIndex}:v]fps=${fps},trim=start_pts=${sf}:end_pts=${sf + shot.frames},setpts=PTS-STARTPTS,` +
      `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},` +
      `${punchCrop(plan, shot)}setsar=1,format=yuv420p,${COLOR_TAGS}`,
  };
}

const flashShots = (plan: EdlPlan): PlannedShot[] =>
  plan.shots.filter((s) => s.transition === 'flash' && s.outFrame > 0);

/**
 * The untinted "flash" transitions over the joined picture, from [base] to
 * `out`: a luma lift. A tinted flash is added in RGB (tintedFlashChain).
 */
function flashChain(plan: EdlPlan, out: string): string {
  const flashes = plan.flash.color === undefined ? flashShots(plan) : [];
  if (flashes.length === 0) return `[base]null${out}`;
  const { strength, duration } = plan.flash;
  // Time from the frame number (n / fps), not `t`: batch intermediates store
  // millisecond timestamps, and t = 5.708 for frame 137 missed a flash
  // starting at 5.7083.
  const now = `n/${plan.fps}`;
  const terms = flashes.map((s) => {
    const t = (s.outFrame / plan.fps).toFixed(4);
    return `if(between(${now}\\,${t}\\,${t}+${duration})\\,${strength}*(1-(${now}-${t})/${duration})\\,0)`;
  });
  return `[base]eq=brightness=${terms.join('+')}:eval=frame${out}`;
}

/**
 * Tinted flashes, in planar RGB from `inp` to `out`: the colour, scaled by
 * strength and decaying linearly over `duration`, added to the picture. Only
 * the flash frames are evaluated (enable=); the frame index comes from the
 * timestamps, as in the window chains.
 */
function tintedFlashChain(plan: EdlPlan, inp: string, out: string, n: number): string[] {
  const { width: W, height: H, fps, totalFrames } = plan;
  const { strength, duration, color } = plan.flash;
  const frames = Math.max(1, Math.round(duration * fps));
  const f = `round(T*${fps})`;
  const flashes = flashShots(plan);
  const terms = flashes.map(
    (s) =>
      `if(between(${f}\\,${s.outFrame}\\,${s.outFrame + frames - 1})\\,${strength}*(1-(${f}-${s.outFrame})/${frames})\\,0)`,
  );
  const gate = flashes.map(
    (s) =>
      `between(t\\,${((s.outFrame - 0.5) / fps).toFixed(6)}\\,${((s.outFrame + frames - 0.5) / fps).toFixed(6)})`,
  );
  return [
    `color=c=${color}:s=${W}x${H}:r=${fps},format=gbrp,trim=end_frame=${totalFrames}[tc${n}]`,
    `${inp}[tc${n}]blend=all_expr=min(255\\,A+B*(${terms.join('+')})):enable=${gate.join('+')}${out}`,
  ];
}

/**
 * A colour layer (dip or fade), as rgba from `startFrame`, its alpha ramped
 * by fade filters: full on a dip's cut frame, on the opening fade's first
 * frame and on the closing fade's last.
 */
function layerChain(plan: EdlPlan, layer: PlannedLayer, out: string): string {
  const { width: W, height: H, fps } = plan;
  const { frames } = layer;
  const half = frames / 2;
  const ramp =
    layer.kind === 'dip'
      ? `fade=t=in:s=0:n=${half}:alpha=1,fade=t=out:s=${half}:n=${half}:alpha=1`
      : layer.kind === 'fade_in'
        ? `fade=t=out:s=0:n=${frames}:alpha=1`
        : `fade=t=in:s=0:n=${Math.max(1, frames - 1)}:alpha=1`;
  return (
    `color=c=${layer.color}:s=${W}x${H}:r=${fps},format=rgba,trim=end_frame=${frames},${ramp},` +
    // Padded transparent: the overlay is gated to the layer's frames, but an
    // opaque pad frame that slipped through the gate would show as black.
    `tpad=start=${layer.startFrame}:start_mode=add:color=black@0${out}`
  );
}

/** Composite a window stream over the picture on its frames only. */
function windowOverlay(
  plan: EdlPlan,
  inp: string,
  win: string,
  start: number,
  frames: number,
  out: string,
): string {
  // Gated by time with half a frame either side: the joined picture's
  // timestamps are microseconds, and the frame count is off by one in
  // two-input filters (see sweepChain).
  return (
    `${inp}${win}overlay=format=gbrp:eof_action=pass:` +
    `enable=between(t\\,${((start - 0.5) / plan.fps).toFixed(6)}\\,${((start + frames - 0.5) / plan.fps).toFixed(6)})${out}`
  );
}

/**
 * A dissolve's window, as [sw<n>] in gbrp padded to its output frames: the
 * two shots in song sync, mixed linearly. Window frame i shows (i+1)/(frames+1)
 * of the incoming shot, so neither end repeats a pure frame of a shot.
 */
function dissolveChain(
  plan: EdlPlan,
  win: PlannedWindow,
  n: number,
  clipPath: (clip: string) => string,
  firstInput: number,
): { inputs: GraphInput[]; filters: string[] } {
  const from = shotChain(plan, win.from, clipPath, firstInput);
  const to = shotChain(plan, win.to, clipPath, firstInput + 1);
  const q = `((round(T*${plan.fps})+1)/${win.frames + 1})`;
  return {
    inputs: [from.input, to.input],
    filters: [
      `${from.filter},format=gbrp[sa${n}]`,
      `${to.filter},format=gbrp[sb${n}]`,
      `[sa${n}][sb${n}]blend=all_expr=A*(1-${q})+B*${q},tpad=start=${win.startFrame}:start_mode=add[sw${n}]`,
    ],
  };
}

/**
 * One element stream, padded to the whole timeline so its peak lands on the
 * cut: the prototype's element chain, with the zoom crop computed like the
 * punch-in. Pad colour is the blend's neutral (black, or white for
 * multiply-like and dark mattes), so outside its window it changes nothing.
 */
function elementChain(plan: EdlPlan, e: PlannedEffect, input: number, out: string): string {
  const { width: W, height: H, fps } = plan;
  const { fx } = e;
  const pad = ['multiply', 'darken', 'matte_dark'].includes(fx.mode) ? 'white' : 'black';
  const speed =
    fx.post_speed !== 1
      ? `setpts=if(lt(T\\,${e.toPeak.toFixed(4)})\\,PTS\\,(${e.toPeak.toFixed(4)}+(T-${e.toPeak.toFixed(4)})/${fx.post_speed})/TB),`
      : '';
  let tail = '';
  if (fx.tail !== undefined) {
    const len = e.toPeak + fx.tail;
    tail = `trim=duration=${len.toFixed(4)},fade=t=out:st=${Math.max(0, len - 0.25).toFixed(4)}:d=0.25:color=${pad},`;
  }
  const zoom = punchCrop(plan, { punch: fx.zoom, fx: fx.cx, fy: fx.cy });
  // Padded and cut in FRAMES to exactly the timeline's length. The
  // prototype's trim=duration came out a frame short, and with shortest=1 on
  // the blend then dropped the video's last frame.
  return (
    `[${input}:v]trim=start=${e.elIn.toFixed(4)},setpts=PTS-STARTPTS,${speed}${tail}` +
    `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},${zoom}fps=${fps},setsar=1,format=gbrp,` +
    `tpad=start=${Math.round(e.delay * fps)}:start_mode=add:color=${pad}:` +
    `stop=${plan.totalFrames}:stop_mode=add:color=${pad},trim=end_frame=${plan.totalFrames}${out}`
  );
}

/**
 * A sweep's window, as [sw<n>] in gbrp, padded so its frames sit at their
 * output frame numbers: the two shots, in song sync, split at the edge
 * (incoming on the left), with the still matted over the edge. The still
 * is dark on white, so its alpha is inverted luma through the lo..hi ramp.
 *
 * The edge and the still share one smoothstep progress, q = frame/(frames-1),
 * so the first frame is all outgoing shot and the last all incoming. The
 * prototype timed the still by `dur` and the reveal by whole frames, so the
 * still drifted up to ~20 px off the edge it covers at 1080p.
 */
function sweepChain(
  plan: EdlPlan,
  sweep: PlannedWindow,
  fx: EdlFx,
  n: number,
  clipPath: (clip: string) => string,
  firstInput: number,
): { inputs: GraphInput[]; filters: string[] } {
  const { width: W, height: H, fps } = plan;
  const from = shotChain(plan, sweep.from, clipPath, firstInput);
  const to = shotChain(plan, sweep.to, clipPath, firstInput + 1);
  // Read twice, like a matte element: a split shared buffers with the colour copy.
  const still = {
    options: ['-loop', '1', '-t', (sweep.frames / fps + 0.5).toFixed(3)],
    path: clipPath(fx.src as string),
  };
  const [ic, ia] = [firstInput + 2, firstInput + 3];
  const flip = fx.hflip ? 'hflip,' : '';
  const size = `scale=-2:${Math.round(H * fx.scale)},fps=${fps}`;
  const blur = fx.blur ? `,avgblur=sizeX=${fx.blur}:sizeY=1` : '';
  const grade = fx.grade ? `,${fx.grade}` : '';
  // The window's own frame number, from its timestamps (they start at 0 on
  // the 1/fps grid). Not N/n: in these two-input filters the count read 1
  // on the first frame, which put the still a frame ahead.
  const edge = (time: string): string => {
    const q = `min(1\\,max(0\\,round(${time}*${fps})/${sweep.frames - 1}))`;
    return `(-${fx.margin_px}+${W + 2 * fx.margin_px}*${q}*${q}*(3-2*${q}))`;
  };
  return {
    inputs: [from.input, to.input, still, still],
    filters: [
      `${from.filter},format=gbrp[sa${n}]`,
      `${to.filter},format=gbrp[sb${n}]`,
      `[sa${n}][sb${n}]blend=all_expr=if(lt(X\\,${edge('T')})\\,B\\,A)[sx${n}]`,
      `[${ic}:v]${flip}${size},format=rgba${grade}${blur}[wc${n}]`,
      `[${ia}:v]${flip}${size},format=gray,negate,lut=y=clip((val-${fx.lo})*255/(${fx.hi}-${fx.lo})\\,0\\,255)${blur}[wa${n}]`,
      `[wc${n}][wa${n}]alphamerge[wo${n}]`,
      `[sx${n}][wo${n}]overlay=x=${edge('t')}-overlay_w/2:y=(main_h-overlay_h)/2:format=gbrp:shortest=1,` +
        `tpad=start=${sweep.startFrame}:start_mode=add[sw${n}]`,
    ],
  };
}

/**
 * Everything after the shots are joined, from [base] to [vout]: flashes,
 * then each sweep, dissolve and element in cut order, then the dips and
 * fades over everything. These composite in planar RGB (blending in YUV
 * tinted everything green in the prototype), converted once for the whole
 * chain; the prototype converted to RGB and back for every element. Each
 * element adds an input (two for a matte: reading the file twice keeps the
 * matte from sharing buffers with, and tinting, the colour copy).
 */
function finishChain(
  plan: EdlPlan,
  firstInput: number,
  clipPath: (clip: string) => string,
): { inputs: GraphInput[]; filters: string[] } {
  const tinted = plan.flash.color !== undefined && flashShots(plan).length > 0;
  if (plan.effects.length === 0 && plan.layers.length === 0 && !tinted) {
    return { inputs: [], filters: [flashChain(plan, '[vout]')] };
  }
  const inputs: GraphInput[] = [];
  const filters = [flashChain(plan, '[fl]'), '[fl]format=gbrp[c0]'];
  // The picture so far is [c<k>]; each step reads it and writes the next.
  let k = 0;
  const step = (): [string, string] => [`[c${k}]`, `[c${++k}]`];
  const addInput = (path: string): number => {
    inputs.push({ options: ['-threads', '2'], path });
    return firstInput + inputs.length - 1;
  };
  if (tinted) filters.push(...tintedFlashChain(plan, ...step(), 0));
  plan.effects.forEach((e, n) => {
    const { fx } = e;
    const grade = fx.grade ? `,${fx.grade}` : '';
    if (e.window) {
      const win =
        fx.type === 'dissolve'
          ? dissolveChain(plan, e.window, n, clipPath, firstInput + inputs.length)
          : sweepChain(plan, e.window, fx, n, clipPath, firstInput + inputs.length);
      inputs.push(...win.inputs);
      // Only the window's frames are composited; outside it the picture
      // passes through untouched.
      const [inp, out] = step();
      filters.push(
        ...win.filters,
        windowOverlay(plan, inp, `[sw${n}]`, e.window.startFrame, e.window.frames, out),
      );
      return;
    }
    const src = clipPath(fx.src as string);
    filters.push(elementChain(plan, e, addInput(src), `[e${n}]`));
    const [inp, out] = step();
    if (fx.mode === 'matte_dark' || fx.mode === 'matte_light') {
      filters.push(elementChain(plan, e, addInput(src), `[em${n}]`));
      const negate = fx.mode === 'matte_dark' ? 'negate,' : '';
      filters.push(
        `[em${n}]format=gray,${negate}lut=y=clip((val-${fx.lo})*255/(${fx.hi}-${fx.lo})\\,0\\,255)[ea${n}]`,
        `[e${n}]format=rgba${grade}[er${n}]`,
        `[er${n}][ea${n}]alphamerge[eo${n}]`,
        `${inp}[eo${n}]overlay=format=gbrp${out}`,
      );
    } else {
      const graded = grade ? `[e${n}]format=gbrp${grade},format=gbrp[eg${n}]` : '';
      if (graded) filters.push(graded);
      filters.push(`${inp}[${graded ? `eg${n}` : `e${n}`}]blend=all_mode=${fx.mode}${out}`);
    }
  });
  plan.layers.forEach((layer, n) => {
    const [inp, out] = step();
    filters.push(
      layerChain(plan, layer, `[ly${n}]`),
      windowOverlay(plan, inp, `[ly${n}]`, layer.startFrame, layer.frames, out),
    );
  });
  filters.push(`[c${k}]format=yuv420p,${COLOR_TAGS}[vout]`);
  return { inputs, filters };
}

/** Single pass: input 0 is the audio, then one input per shot. */
export function buildFilterGraph(
  plan: EdlPlan,
  paths: { audio: string; clip: (clip: string) => string },
): FilterGraph {
  const shots = shotChains(plan, plan.shots, paths.clip, 1, '[base]');
  const finish = finishChain(plan, 1 + shots.inputs.length, paths.clip);
  return {
    inputs: [{ options: [], path: paths.audio }, ...shots.inputs, ...finish.inputs],
    filter: [...audioChain(plan, 0), ...shots.filters, ...finish.filters].join(';\n'),
    video: '[vout]',
    audio: '[aout]',
  };
}

/** Batched pass 1: one video-only graph per batch of at most `maxShots` shots. */
export function buildBatchGraphs(
  plan: EdlPlan,
  clipPath: (clip: string) => string,
  maxShots = shotsPerPass(),
): Array<Omit<FilterGraph, 'audio'> & { frames: number }> {
  const graphs: Array<Omit<FilterGraph, 'audio'> & { frames: number }> = [];
  for (let i = 0; i < plan.shots.length; i += maxShots) {
    const batch = plan.shots.slice(i, i + maxShots);
    const { inputs, filters } = shotChains(plan, batch, clipPath, 0, '[vout]');
    graphs.push({
      inputs,
      filter: filters.join(';\n'),
      video: '[vout]',
      frames: batch.reduce((sum, s) => sum + s.frames, 0),
    });
  }
  return graphs;
}

/** Batched pass 2: input 0 is the audio, then the batch files in order, then elements. */
export function buildJoinGraph(
  plan: EdlPlan,
  audio: string,
  batches: string[],
  clipPath: (clip: string) => string,
): FilterGraph {
  const inputs: GraphInput[] = [
    { options: [], path: audio },
    ...batches.map((path) => ({ options: [], path })),
  ];
  // fps= puts the batch files' millisecond timestamps back on the exact
  // frame grid (each is within half a frame, so nothing is dropped or
  // doubled). Off-grid, an element blend's frame sync emitted an extra frame.
  const join = `${batches.map((_, i) => `[${i + 1}:v]`).join('')}concat=n=${batches.length}:v=1:a=0,fps=${plan.fps}[base]`;
  const finish = finishChain(plan, inputs.length, clipPath);
  inputs.push(...finish.inputs);
  return {
    inputs,
    filter: [...audioChain(plan, 0), join, ...finish.filters].join(';\n'),
    video: '[vout]',
    audio: '[aout]',
  };
}
