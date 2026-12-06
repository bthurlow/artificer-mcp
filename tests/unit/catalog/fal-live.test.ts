import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  __resetFalLiveCacheForTests,
  formatPrice,
  getLiveModels,
  getLivePrices,
  getModelSchema,
  getModelSchemas,
  lastLiveError,
  liveEnabled,
  liveNotice,
  searchLiveModels,
  toLiveModel,
} from '../../../src/catalog/fal-live.js';
import { applyLive, collectFalModels, falModelInfo } from '../../../src/catalog/catalog.js';

const raw = (id: string, status = 'active', extra: Record<string, unknown> = {}) => ({
  endpoint_id: id,
  metadata: { display_name: id, category: 'text-to-video', description: `about ${id}`, status },
  retires_at: null,
  replacement: null,
  ...extra,
});

/** A fetch stub answering from a handler, recording every URL. */
function stubFetch(handler: (url: URL) => { status?: number; body: unknown }) {
  const urls: URL[] = [];
  const fn = vi.fn((input: string) => {
    const url = new URL(input);
    urls.push(url);
    const { status = 200, body } = handler(url);
    return Promise.resolve({
      ok: status < 400,
      status,
      json: () => Promise.resolve(body),
    });
  });
  vi.stubGlobal('fetch', fn);
  return urls;
}

describe('fal-live', () => {
  beforeEach(() => {
    __resetFalLiveCacheForTests();
    process.env['ARTIFICER_FAL_LIVE'] = 'on';
    delete process.env['FAL_KEY'];
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    process.env['ARTIFICER_FAL_LIVE'] = 'off';
    delete process.env['FAL_KEY'];
  });

  it('is off when ARTIFICER_FAL_LIVE=off', () => {
    expect(liveEnabled({ ARTIFICER_FAL_LIVE: 'OFF' })).toBe(false);
    expect(liveEnabled({})).toBe(true);
  });

  it('normalises a model, accepting a string or object replacement', () => {
    expect(
      toLiveModel(raw('a', 'deprecated', { retires_at: '2026-11-11T00:00:00Z', replacement: 'b' })),
    ).toMatchObject({
      endpointId: 'a',
      status: 'deprecated',
      retiresAt: '2026-11-11T00:00:00Z',
      replacement: 'b',
    });
    expect(
      toLiveModel(raw('a', 'active', { replacement: { endpoint_id: 'c' } }))?.replacement,
    ).toBe('c');
    expect(toLiveModel({})).toBeNull();
    // Publish date and release group, when fal gives them.
    expect(
      toLiveModel({
        endpoint_id: 'd',
        metadata: { status: 'active', date: '2026-10-05T17:04:50Z', group: { key: 'vidu-q4' } },
      }),
    ).toMatchObject({ publishedAt: '2026-10-05T17:04:50Z', group: 'vidu-q4' });
  });

  it('finds models in batches of 50, marks unlisted ids null, and caches', async () => {
    const ids = Array.from({ length: 60 }, (_, i) => `m/${i}`);
    const urls = stubFetch((url) => ({
      body: {
        models: url.searchParams
          .getAll('endpoint_id')
          .filter((id) => id !== 'm/7')
          .map((id) => raw(id)),
        next_cursor: null,
      },
    }));
    const out = await getLiveModels(ids);
    expect(urls).toHaveLength(2);
    expect(urls[0].searchParams.getAll('endpoint_id')).toHaveLength(50);
    expect(out.get('m/0')?.status).toBe('active');
    expect(out.get('m/7')).toBeNull();
    expect(out.size).toBe(60);
    await getLiveModels(ids);
    expect(urls).toHaveLength(2);
  });

  it('returns an empty map when the lookup fails or live lookups are off', async () => {
    stubFetch(() => ({ status: 503, body: {} }));
    expect((await getLiveModels(['a'])).size).toBe(0);
    expect(lastLiveError()).toContain('HTTP 503');
    process.env['ARTIFICER_FAL_LIVE'] = 'off';
    expect((await getLiveModels(['a'])).size).toBe(0);
  });

  it('says why when fal rate-limits, and clears the error after a success', async () => {
    stubFetch(() => ({ status: 429, body: {} }));
    await getLiveModels(['a']);
    expect(lastLiveError()).toContain('set FAL_KEY');
    stubFetch(() => ({ body: { models: [raw('b')] } }));
    await getLiveModels(['b']);
    expect(lastLiveError()).toBeNull();
  });

  it('isolates an unlisted id when fal 404s its whole batch', async () => {
    // fal answers 404 ("Endpoint(s) not found") for any find call that
    // includes one id it doesn't list, so one retired route would otherwise
    // hide the status of the other 49 in its batch.
    const ids = Array.from({ length: 50 }, (_, i) => `m/${i}`);
    const urls = stubFetch((url) => {
      const asked = url.searchParams.getAll('endpoint_id');
      return asked.includes('m/7')
        ? { status: 404, body: { error: { type: 'not_found' } } }
        : { body: { models: asked.map((id) => raw(id)) } };
    });
    const out = await getLiveModels(ids);
    expect(out.size).toBe(50);
    expect(out.get('m/7')).toBeNull();
    expect(out.get('m/8')?.status).toBe('active');
    expect(lastLiveError()).toBeNull();
    // 1 + 2 per level of halving down to the single id (50 → 25 → 13 → 7 → 4 → 2 → 1).
    expect(urls.length).toBeLessThan(20);
  });

  it('treats a 404 schema lookup as no schema, not an error', async () => {
    stubFetch(() => ({ status: 404, body: { error: { type: 'not_found' } } }));
    expect(await getModelSchema('gone')).toBeUndefined();
    expect(lastLiveError()).toBeNull();
  });

  it('keeps the batches that succeeded when another fails', async () => {
    const ids = Array.from({ length: 60 }, (_, i) => `m/${i}`);
    stubFetch((url) =>
      url.searchParams.getAll('endpoint_id').includes('m/55')
        ? { status: 500, body: {} }
        : { body: { models: url.searchParams.getAll('endpoint_id').map((id) => raw(id)) } },
    );
    const out = await getLiveModels(ids);
    expect(out.size).toBe(50);
    expect(out.has('m/55')).toBe(false);
  });

  it('follows next_cursor for an expanded schema lookup', async () => {
    const urls = stubFetch((url) =>
      url.searchParams.get('cursor')
        ? { body: { models: [{ ...raw('x'), openapi: { paths: {} } }], next_cursor: null } }
        : { body: { models: [], next_cursor: 'Mg' } },
    );
    expect(await getModelSchema('x')).toEqual({ paths: {} });
    expect(urls[0].searchParams.get('expand')).toBe('openapi-3.0');
    expect(urls[0].searchParams.get('limit')).toBe('10');
    expect(urls).toHaveLength(2);
  });

  it('fetches several schemas by page, caches them, and leaves a failed batch out', async () => {
    const urls = stubFetch((url) => {
      const ids = url.searchParams.getAll('endpoint_id');
      return {
        body: { models: ids.map((id) => ({ ...raw(id), openapi: { id } })), next_cursor: null },
      };
    });
    const out = await getModelSchemas(['a', 'b']);
    expect(out.get('a')).toEqual({ id: 'a' });
    expect(out.get('b')).toEqual({ id: 'b' });
    expect(urls).toHaveLength(1);
    expect(urls[0].searchParams.get('expand')).toBe('openapi-3.0');
    // Cached: no second request.
    await getModelSchemas(['a']);
    expect(urls).toHaveLength(1);
    // A rate-limited batch is absent, not cached as "no schema".
    stubFetch(() => ({ status: 429, body: {} }));
    expect((await getModelSchemas(['c'])).has('c')).toBe(false);
    expect(lastLiveError()).toMatch(/429/);
  });

  it('prices need FAL_KEY and send it', async () => {
    const urls = stubFetch(() => ({
      body: { prices: [{ endpoint_id: 'a', unit_price: 0.05, unit: 'image', currency: 'USD' }] },
    }));
    expect((await getLivePrices(['a'])).size).toBe(0);
    expect(urls).toHaveLength(0);
    process.env['FAL_KEY'] = 'k';
    const fn = vi.mocked(fetch);
    const prices = await getLivePrices(['a', 'b']);
    expect(prices.get('a')).toEqual({ unitPrice: 0.05, unit: 'image', currency: 'USD' });
    expect(prices.get('b')).toBeNull();
    expect(fn.mock.calls[0][1]).toMatchObject({ headers: { Authorization: 'Key k' } });
  });

  it('searches with q and category', async () => {
    const urls = stubFetch(() => ({ body: { models: [raw('kling/v4/image-to-video')] } }));
    const out = await searchLiveModels({ query: 'kling 4', category: 'image-to-video', limit: 5 });
    expect(out[0].endpointId).toBe('kling/v4/image-to-video');
    expect(urls[0].searchParams.get('q')).toBe('kling 4');
    expect(urls[0].searchParams.get('category')).toBe('image-to-video');
    expect(urls[0].searchParams.get('limit')).toBe('5');
  });

  it('formats prices and notices', () => {
    expect(formatPrice({ unitPrice: 0.05, unit: 'image', currency: 'USD' })).toBe(
      '$0.05 per image',
    );
    const now = new Date('2026-12-06T00:00:00Z');
    const m = toLiveModel(
      raw('a', 'deprecated', { retires_at: '2026-11-11T00:00:00Z', replacement: 'b' }),
    )!;
    expect(liveNotice(m, now)).toBe(
      'fal lists this endpoint as deprecated; retired 2026-11-11; requests re-route to b.',
    );
    expect(liveNotice({ ...m, retiresAt: '2026-12-27T00:00:00Z', replacement: null }, now)).toBe(
      'fal lists this endpoint as deprecated; retires 2026-12-27.',
    );
    // Still active, but scheduled to retire.
    const active = { ...m, status: 'active', retiresAt: '2027-01-04T08:00:00Z' };
    expect(liveNotice(active, now)).toBe(
      'fal has scheduled this endpoint to retire on 2027-01-04; fal names b as its replacement.',
    );
    expect(liveNotice({ ...active, replacement: null }, now)).toBe(
      'fal has scheduled this endpoint to retire on 2027-01-04.',
    );
  });
});

describe('applyLive', () => {
  const route = {
    provider: 'fal',
    tool: 'fal_generate_video',
    model: 'a',
    cost: '$1',
    key_env_var: 'FAL_KEY',
    stub: false,
  };

  it('marks deprecated and gone routes, and adds the price', () => {
    const models = new Map([
      ['a', toLiveModel(raw('a', 'deprecated'))],
      ['gone', null],
    ]);
    const prices = new Map([['a', { unitPrice: 0.3, unit: 'second', currency: 'USD' }]]);
    const out = applyLive(route, { models, prices });
    expect(out.deprecated).toContain('deprecated');
    expect(out.price).toBe('$0.3 per second');
    expect(applyLive({ ...route, model: 'gone' }, { models, prices }).deprecated).toContain(
      'no longer lists',
    );
  });

  it('hides an active route fal has scheduled to retire', () => {
    const models = new Map([
      ['a', toLiveModel(raw('a', 'active', { retires_at: '2099-01-01T00:00:00Z' }))],
    ]);
    const out = applyLive(route, { models, prices: new Map() });
    expect(out.deprecated).toBe('fal has scheduled this endpoint to retire on 2099-01-01.');
  });

  it('leaves unchecked, active and non-fal routes alone', () => {
    const models = new Map([['a', toLiveModel(raw('a'))]]);
    expect(applyLive(route, { models, prices: new Map() })).toEqual(route);
    expect(applyLive({ ...route, model: 'x' }, { models, prices: new Map() })).toEqual({
      ...route,
      model: 'x',
    });
    expect(
      applyLive(
        { ...route, provider: 'google' },
        { models: new Map([['a', null]]), prices: new Map() },
      ),
    ).toEqual({
      ...route,
      provider: 'google',
    });
  });
});

describe('collectFalModels and falModelInfo', () => {
  const data = {
    video: {
      general: [
        {
          slug: 'kling-3-pro-i2v',
          prompt_guide: 'kling_video_prompt_guide',
          access_routes: [
            {
              provider: 'fal',
              tool: 'fal_generate_video',
              model: 'fal-ai/kling-video/v3/pro/image-to-video',
              cost: '$',
              key_env_var: 'FAL_KEY',
              stub: false,
            },
          ],
        },
        {
          slug: 'veo-3.1-t2v',
          prompt_guide: 'veo_video_prompt_guide',
          access_routes: [
            {
              provider: 'google',
              tool: 'x',
              model: 'veo',
              cost: '$',
              key_env_var: 'K',
              stub: false,
            },
          ],
        },
      ],
    },
  };
  const catalog = () => Promise.resolve({ ok: true as const, data });
  const KLING = 'fal-ai/kling-video/v3/pro/image-to-video';
  const doc = {
    paths: {
      '/x': {
        post: {
          requestBody: {
            content: { 'application/json': { schema: { $ref: '#/components/schemas/In' } } },
          },
        },
      },
    },
    components: {
      schemas: { In: { required: ['prompt'], properties: { prompt: { type: 'string' } } } },
    },
  };

  it('collects only fal model ids', () => {
    expect(collectFalModels(data)).toEqual([KLING]);
  });

  it('resolves a slug, and reports status, price, inputs and the catalog entry', async () => {
    const out = await falModelInfo(
      { model: 'kling-3-pro-i2v', limit: 20 },
      {
        catalog,
        models: () => Promise.resolve(new Map([[KLING, toLiveModel(raw(KLING))]])),
        prices: () =>
          Promise.resolve(
            new Map([[KLING, { unitPrice: 0.112, unit: 'second', currency: 'USD' }]]),
          ),
        schema: () => Promise.resolve(doc),
      },
    );
    expect(out).toMatchObject({
      endpoint_id: KLING,
      status: 'active',
      price: '$0.112 per second',
      in_catalog: [{ slug: 'kling-3-pro-i2v', prompt_guide: 'kling_video_prompt_guide' }],
      inputs: [{ name: 'prompt', type: 'string', required: true }],
    });
  });

  it('says when fal no longer lists a model', async () => {
    const out = await falModelInfo(
      { model: KLING, limit: 20 },
      {
        catalog,
        models: () => Promise.resolve(new Map([[KLING, null]])),
        prices: () => Promise.resolve(new Map()),
        schema: () => Promise.resolve(undefined),
      },
    );
    expect(out).toMatchObject({ found: false });
    expect(String(out['detail'])).toContain('retired');
  });

  it('errors when fal cannot be reached, rather than calling the model gone', async () => {
    await expect(
      falModelInfo(
        { model: KLING, limit: 20 },
        {
          catalog,
          models: () => Promise.resolve(new Map()),
          prices: () => Promise.resolve(new Map()),
          schema: () => Promise.resolve(undefined),
        },
      ),
    ).rejects.toThrow("couldn't reach fal's catalog");
  });

  it('searches and marks catalogued results', async () => {
    const out = await falModelInfo(
      { query: 'kling', limit: 5 },
      {
        catalog,
        search: () =>
          Promise.resolve([toLiveModel(raw(KLING))!, toLiveModel(raw('kling/v4/image-to-video'))!]),
      },
    );
    const results = out['results'] as Array<{ endpoint_id: string; in_catalog: unknown }>;
    expect(results[0].in_catalog).not.toBeNull();
    expect(results[1].in_catalog).toBeNull();
  });

  it('needs exactly one mode', async () => {
    await expect(falModelInfo({ limit: 20 }, { catalog })).rejects.toThrow('pass `model`');
    await expect(falModelInfo({ model: 'x', query: 'y', limit: 20 }, { catalog })).rejects.toThrow(
      'not both',
    );
  });
});
