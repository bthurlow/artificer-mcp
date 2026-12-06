import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  type LiveDeps,
  currentModelsSection,
  formatOption,
} from '../../../src/guides/live-section.js';
import type { LiveModel, LivePrice } from '../../../src/catalog/fal-live.js';

const route = (model: string, provider = 'fal', tool = 'fal_generate_video') => ({
  provider,
  tool,
  model,
  cost: '',
  key_env_var: provider === 'fal' ? 'FAL_KEY' : 'GOOGLE_API_KEY',
  stub: false,
});

const data = {
  video: {
    general: [
      {
        slug: 'vidu-q3-t2v',
        prompt_guide: 'vidu_prompt_guide',
        access_routes: [route('fal-ai/vidu/q3/text-to-video')],
      },
      {
        slug: 'vidu-q1-t2v',
        prompt_guide: 'vidu_prompt_guide',
        access_routes: [route('fal-ai/vidu/q1/text-to-video')],
      },
      {
        slug: 'vidu-old',
        prompt_guide: 'vidu_prompt_guide',
        access_routes: [
          route('fal-ai/vidu/old'),
          route('vidu-old-native', 'google', 'gemini_generate_video'),
        ],
      },
      {
        slug: 'other-model',
        prompt_guide: 'other_prompt_guide',
        access_routes: [route('fal-ai/vidu/q2/text-to-video')],
      },
    ],
  },
};

const model = (endpointId: string, extra: Partial<LiveModel> = {}): LiveModel => ({
  endpointId,
  category: 'text-to-video',
  status: 'active',
  retiresAt: null,
  replacement: null,
  ...extra,
});

const schema = {
  openapi: '3.0.0',
  paths: {
    '/fal-ai/vidu/q3/text-to-video': {
      post: {
        requestBody: {
          content: { 'application/json': { schema: { $ref: '#/components/schemas/Input' } } },
        },
      },
    },
  },
  components: {
    schemas: {
      Input: {
        type: 'object',
        'x-fal-order-properties': ['prompt', 'duration', 'resolution'],
        required: ['prompt'],
        properties: {
          prompt: { type: 'string' },
          duration: { type: 'integer', minimum: 1, maximum: 16, default: 5 },
          resolution: { type: 'string', enum: ['540p', '720p', '1080p'], default: '720p' },
        },
      },
    },
  },
};

function deps(over: Partial<LiveDeps> = {}): LiveDeps {
  return {
    catalog: async () => ({ ok: true, data }) as never,
    models: async (ids) =>
      new Map<string, LiveModel | null>(
        ids.map((id) => [
          id,
          id === 'fal-ai/vidu/old'
            ? null
            : id === 'fal-ai/vidu/q1/text-to-video'
              ? model(id, { status: 'deprecated', retiresAt: '2027-01-15T00:00:00Z' })
              : model(id, { publishedAt: '2026-06-01T00:00:00Z' }),
        ]),
      ),
    prices: async (ids) =>
      new Map<string, LivePrice | null>(
        ids.map((id) => [id, { unitPrice: 0.07, unit: 'second', currency: 'USD' }]),
      ),
    schemas: async (ids) => new Map(ids.map((id) => [id, schema])),
    search: async () => [
      model('fal-ai/vidu/q4/image-to-video', {
        category: 'image-to-video',
        displayName: 'Vidu Q4',
      }),
      model('fal-ai/vidu/q4/text-to-video', {
        displayName: 'Vidu Q4 T2V',
        publishedAt: '2026-10-05T00:00:00Z',
      }),
      // Older than the guide's newest model: a version the catalog skipped.
      model('fal-ai/vidu/q2/text-to-video/legacy', { publishedAt: '2026-01-01T00:00:00Z' }),
      model('fal-ai/vidu/q5/text-to-video', { status: 'deprecated' }),
      model('fal-ai/vidu/q2/text-to-video'),
      model('fal-ai/other/text-to-video'),
    ],
    now: new Date('2026-12-06T00:00:00Z'),
    ...over,
  };
}

describe('currentModelsSection', () => {
  let saved: string | undefined;
  beforeEach(() => {
    saved = process.env['ARTIFICER_FAL_LIVE'];
    delete process.env['ARTIFICER_FAL_LIVE'];
  });
  afterEach(() => {
    if (saved === undefined) delete process.env['ARTIFICER_FAL_LIVE'];
    else process.env['ARTIFICER_FAL_LIVE'] = saved;
  });

  it("lists the guide's fal routes with live status, price and options", async () => {
    const text = await currentModelsSection('vidu_prompt_guide', {}, deps());
    expect(text).toContain('## Current models (live from fal)');
    expect(text).toContain(
      '| `vidu-q3-t2v` | `fal-ai/vidu/q3/text-to-video` | active | $0.07 per second | duration 1–16 (default 5); resolution 540p, 720p, 1080p (default 720p) |',
    );
    // Another guide's route stays out.
    expect(text).not.toContain('other-model');
    // A non-fal route is listed, unchecked.
    expect(text).toContain(
      '- `vidu-old`: google, `gemini_generate_video` with model `vidu-old-native`',
    );
  });

  it('warns about retired and deprecated routes', async () => {
    const text = await currentModelsSection('vidu_prompt_guide', {}, deps());
    expect(text).toContain('**Retirement warnings.**');
    expect(text).toContain(
      '- `vidu-old` (`fal-ai/vidu/old`): fal no longer lists it; it is retired.',
    );
    expect(text).toMatch(/- `vidu-q1-t2v` .*deprecated; retires 2027-01-15/);
    expect(text).toContain(
      '| `vidu-old` | `fal-ai/vidu/old` | **retired** (fal no longer lists it) |',
    );
    expect(text).toContain('| **deprecated** |');
  });

  it('lists active, uncatalogued models of the family in the same category', async () => {
    const text = await currentModelsSection('vidu_prompt_guide', { families: ['vidu'] }, deps());
    expect(text).toContain("**Newer on fal, not in artificer's catalog** (1)");
    expect(text).toContain('- `fal-ai/vidu/q4/text-to-video`: Vidu Q4 T2V');
    // Other category, deprecated, catalogued (under another guide), older, other family: left out.
    expect(text).not.toContain('legacy');
    expect(text).not.toContain('q4/image-to-video');
    expect(text).not.toContain('q5');
    expect(text).not.toMatch(/- `fal-ai\/vidu\/q2/);
    expect(text).not.toContain('fal-ai/other');
  });

  it('skips the family search without families, and says when it fails', async () => {
    let searched = false;
    const none = await currentModelsSection(
      'vidu_prompt_guide',
      {},
      deps({
        search: async () => {
          searched = true;
          return [];
        },
      }),
    );
    expect(searched).toBe(false);
    expect(none).not.toContain('Newer on fal');
    const failed = await currentModelsSection(
      'vidu_prompt_guide',
      { families: ['vidu'] },
      deps({
        search: async () => {
          throw new Error('HTTP 429');
        },
      }),
    );
    expect(failed).toContain("Couldn't search fal for newer versions");
  });

  it("says when options couldn't be read", async () => {
    const text = await currentModelsSection(
      'vidu_prompt_guide',
      {},
      deps({ schemas: async () => new Map() }),
    );
    expect(text).toContain("Options couldn't be read for 2 of these just now");
  });

  it("falls back to a note when fal can't be reached", async () => {
    const text = await currentModelsSection(
      'vidu_prompt_guide',
      { families: ['vidu'] },
      deps({ models: async () => new Map() }),
    );
    expect(text).toContain("Couldn't reach fal's catalog");
    expect(text).not.toContain('| Slug |');
  });

  it('says so when live lookups are off', async () => {
    process.env['ARTIFICER_FAL_LIVE'] = 'off';
    const text = await currentModelsSection('vidu_prompt_guide', {}, deps());
    expect(text).toContain('Live lookups are off');
  });

  it('is empty for a guide with no catalog routes', async () => {
    expect(await currentModelsSection('ass_karaoke_prompt_guide', {}, deps())).toBe('');
  });
});

describe('formatOption', () => {
  it('formats enums, ranges, booleans and defaults', () => {
    expect(formatOption({ name: 'resolution', required: false, enum: ['720p', '1080p'] })).toBe(
      'resolution 720p, 1080p',
    );
    expect(
      formatOption({
        name: 'duration',
        required: false,
        enum: [1, 2, 3, 4, 5, 6, 7, 8, 9],
        default: 5,
      }),
    ).toBe('duration 1, 2, 3, 4, 5, 6, 7, 8, … (default 5)');
    expect(formatOption({ name: 'num_frames', required: false, minimum: 9 })).toBe(
      'num_frames 9–…',
    );
    expect(
      formatOption({ name: 'generate_audio', required: false, type: 'boolean', default: true }),
    ).toBe('generate_audio on/off (default true)');
    expect(formatOption({ name: 'aspect_ratio', required: false, type: 'string' })).toBeNull();
  });
});
