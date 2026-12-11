/**
 * Integration — the nano-banana output-format fix (TODO #25) against real
 * ImageMagick. No Gemini call: the model's JPEG-for-a-.png behavior is
 * reproduced with a real JPEG, which is exactly what the API returns.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { compositeThroughMask, matchRequestedFormat } from '../../src/generation/nanobanana.js';
import { imageDimensions, sniffImageFormat } from '../../src/generation/image-bytes.js';

const execFileAsync = promisify(execFile);

function hasMagickSync(): boolean {
  try {
    execFileSync('magick', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}
const hasMagick = hasMagickSync();
if (!hasMagick) {
  // eslint-disable-next-line no-console
  console.warn('[integration/nanobanana-format] magick not found on PATH — tests skipped.');
}

let dir: string;
let jpegBytes: Buffer;

beforeAll(async () => {
  if (!hasMagick) return;
  dir = join(tmpdir(), `artificer-nb-format-${randomUUID()}`);
  await mkdir(dir, { recursive: true });
  const jpg = join(dir, 'model-output.jpg');
  // 896×1200 is what the 1K default produced at 3:4 in the btmusic report.
  await execFileAsync('magick', ['-size', '896x1200', 'gradient:red-blue', `JPEG:${jpg}`]);
  jpegBytes = await readFile(jpg);
}, 30_000);

afterAll(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
});

describe('Integration: nano-banana output format', () => {
  it.skipIf(!hasMagick)('converts JPEG bytes into a real PNG for a .png output', async () => {
    expect(sniffImageFormat(jpegBytes)?.mime).toBe('image/jpeg');
    const out = await matchRequestedFormat(jpegBytes, join(dir, 'bust.png'), 'image/jpeg');

    expect(out.mime).toBe('image/png');
    expect(out.note).toBe('converted from JPEG to PNG');
    expect(sniffImageFormat(out.bytes)?.mime).toBe('image/png');
    // Conversion must not resize.
    expect(imageDimensions(out.bytes)).toEqual({ width: 896, height: 1200 });
  }, 30_000);

  it.skipIf(!hasMagick)('writes matching bytes untouched', async () => {
    const out = await matchRequestedFormat(jpegBytes, join(dir, 'bust.jpg'), 'image/jpeg');
    expect(out.bytes).toBe(jpegBytes);
    expect(out.note).toBeUndefined();
  });

  it.skipIf(!hasMagick)('converts to WebP when the extension asks for it', async () => {
    const out = await matchRequestedFormat(jpegBytes, join(dir, 'bust.webp'), 'image/jpeg');
    expect(sniffImageFormat(out.bytes)?.mime).toBe('image/webp');
  }, 30_000);
});

describe('Integration: masked-edit composite (TODO #40)', () => {
  /** Mean absolute difference (0–1) between two images over one region. */
  async function regionDiff(a: string, b: string, crop: string): Promise<number> {
    const { stderr, stdout } = await execFileAsync('magick', [
      'compare',
      '-metric',
      'MAE',
      '(',
      a,
      '-crop',
      crop,
      '+repage',
      ')',
      '(',
      b,
      '-crop',
      crop,
      '+repage',
      ')',
      'null:',
    ]).catch((e: { stderr: string; stdout: string }) => e);
    // "123.4 (0.00188)": the normalized value is in parentheses.
    return Number(/\(([\d.e-]+)\)/.exec(stderr || stdout)?.[1]);
  }

  it.skipIf(!hasMagick)(
    'keeps pixels outside the mask exactly, takes the result inside, and scales the result to the base',
    async () => {
      const base = join(dir, 'base.png');
      const mask = join(dir, 'mask.png');
      await execFileAsync('magick', ['-size', '400x300', 'gradient:red-yellow', base]);
      await execFileAsync('magick', [
        '-size',
        '400x300',
        'xc:black',
        '-fill',
        'white',
        '-draw',
        'rectangle 200,0 399,299',
        mask,
      ]);
      // The model's result: a different image at a larger size, as JPEG.
      const gen = join(dir, 'gen.jpg');
      await execFileAsync('magick', ['-size', '800x600', 'xc:blue', `JPEG:${gen}`]);

      const out = await compositeThroughMask(await readFile(gen), base, mask);
      expect(sniffImageFormat(out.bytes)?.mime).toBe('image/png');
      expect(imageDimensions(out.bytes)).toEqual({ width: 400, height: 300 });
      expect(out.note).toBe('composited over the base through the mask, scaled from 800×600');

      const result = join(dir, 'result.png');
      await writeFile(result, out.bytes);
      expect(await regionDiff(result, base, '200x300+0+0')).toBe(0);
      const blue = join(dir, 'blue.png');
      await execFileAsync('magick', ['-size', '400x300', 'xc:blue', blue]);
      expect(await regionDiff(result, blue, '200x300+200+0')).toBeLessThan(0.01);
    },
    30_000,
  );
});
