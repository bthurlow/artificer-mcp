import { describe, it, expect } from 'vitest';
import {
  collectFindings,
  issueFor,
  markerFor,
  sharedName,
  type CheckDeps,
  type NewModelFinding,
  type RetiringFinding,
} from '../../../src/catalog/model-check.js';
import type { CatalogData } from '../../../src/catalog/catalog.js';
import type { LiveModel } from '../../../src/catalog/fal-live.js';

const route = (model: string) => ({
  provider: 'fal',
  tool: 'fal_generate_video',
  model,
  cost: '',
  key_env_var: 'FAL_KEY',
  stub: false,
});
const entry = (slug: string, model: string, guide = 'vidu_prompt_guide') => ({
  slug,
  prompt_guide: guide,
  access_routes: [route(model)],
});

const catalog = {
  video: {
    general: [
      entry('vidu-q3-t2v', 'fal-ai/vidu/q3/text-to-video'),
      entry('vidu-q3-i2v', 'fal-ai/vidu/q3/image-to-video'),
      entry('vidu-old', 'fal-ai/vidu/old'),
      entry('vidu-dep', 'fal-ai/vidu/dep'),
      entry('vidu-retiring', 'fal-ai/vidu/retiring'),
      entry('other-t2v', 'fal-ai/other/text-to-video', 'other_prompt_guide'),
    ],
  },
} as unknown as CatalogData;

const model = (endpointId: string, extra: Partial<LiveModel> = {}): LiveModel => ({
  endpointId,
  category: 'text-to-video',
  status: 'active',
  retiresAt: null,
  replacement: null,
  publishedAt: '2026-06-01T00:00:00Z',
  ...extra,
});

const live = new Map<string, LiveModel | null>([
  ['fal-ai/vidu/q3/text-to-video', model('fal-ai/vidu/q3/text-to-video')],
  [
    'fal-ai/vidu/q3/image-to-video',
    model('fal-ai/vidu/q3/image-to-video', { category: 'image-to-video' }),
  ],
  ['fal-ai/vidu/old', null],
  ['fal-ai/vidu/dep', model('fal-ai/vidu/dep', { status: 'deprecated' })],
  [
    'fal-ai/vidu/retiring',
    model('fal-ai/vidu/retiring', {
      retiresAt: '2027-01-04T08:00:00Z',
      replacement: 'fal-ai/vidu/q4/text-to-video',
    }),
  ],
  ['fal-ai/other/text-to-video', model('fal-ai/other/text-to-video')],
]);

const searchResults = [
  model('fal-ai/vidu/q4/text-to-video', {
    displayName: 'Vidu Q4 Text to Video',
    group: 'vidu-q4',
    publishedAt: '2026-10-05T00:00:00Z',
  }),
  model('fal-ai/vidu/q4/image-to-video', {
    displayName: 'Vidu Q4 Image to Video',
    category: 'image-to-video',
    group: 'vidu-q4',
    publishedAt: '2026-10-05T00:00:00Z',
  }),
  model('fal-ai/vidu/q2/legacy', { publishedAt: '2026-01-01T00:00:00Z' }),
  model('fal-ai/vidu/q9', { status: 'deprecated', publishedAt: '2026-11-01T00:00:00Z' }),
];

function deps(over: Partial<CheckDeps> = {}): CheckDeps {
  return {
    catalog,
    guides: new Map([
      ['vidu_prompt_guide', { families: ['vidu'] }],
      ['other_prompt_guide', {}],
    ]),
    models: async (ids) =>
      new Map(ids.filter((id) => live.has(id)).map((id) => [id, live.get(id)!])),
    search: async () => searchResults,
    now: new Date('2026-12-06T00:00:00Z'),
    ...over,
  };
}

describe('collectFindings', () => {
  it('reports routes fal has deprecated, scheduled to retire or stopped listing', async () => {
    const { findings, errors } = await collectFindings(deps());
    expect(errors).toEqual([]);
    const retiring = findings.filter((f): f is RetiringFinding => f.kind === 'retiring');
    expect(retiring.map((f) => f.slug)).toEqual(['vidu-old', 'vidu-dep', 'vidu-retiring']);
    expect(retiring[0].gone).toBe(true);
    expect(retiring[2]).toMatchObject({
      retiresAt: '2027-01-04T08:00:00Z',
      replacement: 'fal-ai/vidu/q4/text-to-video',
      notice: expect.stringContaining('scheduled this endpoint to retire on 2027-01-04'),
    });
  });

  it("groups a newer release's endpoints into one finding, skipping old, inactive and other families", async () => {
    const { findings } = await collectFindings(deps());
    const fresh = findings.filter((f): f is NewModelFinding => f.kind === 'new-model');
    expect(fresh).toHaveLength(1);
    expect(fresh[0]).toMatchObject({
      key: 'vidu-q4',
      name: 'Vidu Q4',
      guides: ['vidu_prompt_guide'],
    });
    expect(fresh[0].endpoints.map((e) => e.endpoint)).toEqual([
      'fal-ai/vidu/q4/image-to-video',
      'fal-ai/vidu/q4/text-to-video',
    ]);
  });

  it('only searches guides that name a family', async () => {
    const queries: string[] = [];
    await collectFindings(
      deps({
        search: async ({ query }) => {
          queries.push(query);
          return [];
        },
      }),
    );
    expect(queries).toEqual(['vidu']);
  });

  it('records failed lookups instead of reading them as findings', async () => {
    const { findings, errors } = await collectFindings(
      deps({
        models: async () => new Map(),
        search: async () => {
          throw new Error('HTTP 429');
        },
      }),
    );
    expect(findings).toEqual([]);
    expect(errors).toEqual(["couldn't look up 6 of 6 fal routes"]);
  });

  it('records a failed family search', async () => {
    const { errors } = await collectFindings(
      deps({
        search: async () => {
          throw new Error('HTTP 429');
        },
      }),
    );
    expect(errors).toEqual(["couldn't search fal for vidu_prompt_guide's family (vidu)"]);
  });
});

describe('issueFor', () => {
  it('drafts a retiring-route issue with its marker', async () => {
    const { findings } = await collectFindings(deps());
    const retiring = findings.find((f) => f.kind === 'retiring' && f.slug === 'vidu-retiring')!;
    const issue = issueFor(retiring);
    expect(issue.title).toBe('Drop `vidu-retiring`: fal retires it 2027-01-04');
    expect(issue.labels).toEqual(['guide-update']);
    expect(issue.body).toContain("**fal's replacement:** `fal-ai/vidu/q4/text-to-video`");
    expect(issue.body.endsWith(markerFor(retiring))).toBe(true);
    expect(markerFor(retiring)).toBe('<!-- fal-model-check:retiring:fal-ai/vidu/retiring -->');

    const gone = findings.find((f) => f.kind === 'retiring' && f.slug === 'vidu-old')!;
    expect(issueFor(gone).title).toBe('Drop `vidu-old`: fal no longer lists it');
    const dep = findings.find((f) => f.kind === 'retiring' && f.slug === 'vidu-dep')!;
    expect(issueFor(dep).title).toBe('Drop `vidu-dep`: fal marks it deprecated');
  });

  it('drafts a new-model issue listing every endpoint of the release', async () => {
    const { findings } = await collectFindings(deps());
    const fresh = findings.find((f) => f.kind === 'new-model')!;
    const issue = issueFor(fresh);
    expect(issue.title).toBe('New fal model: Vidu Q4');
    expect(issue.labels).toEqual(['new-model']);
    expect(issue.body).toContain(
      '| [`fal-ai/vidu/q4/text-to-video`](https://fal.ai/models/fal-ai/vidu/q4/text-to-video) | Vidu Q4 Text to Video | text-to-video | 2026-10-05 |',
    );
    expect(markerFor(fresh)).toBe('<!-- fal-model-check:new-model:vidu-q4 -->');
  });
});

describe('sharedName', () => {
  it('keeps the leading words all names share', () => {
    expect(
      sharedName(['Seedance 2.5 Flash Text to Video', 'Seedance 2.5 Flash Image to Video']),
    ).toBe('Seedance 2.5 Flash');
    expect(sharedName(['Vidu Q4'])).toBe('Vidu Q4');
    expect(sharedName(['Alpha', 'Beta'])).toBe('Alpha');
    expect(sharedName([])).toBe('');
  });
});
