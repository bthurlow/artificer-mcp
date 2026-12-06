/**
 * The fal model check: what in fal's live catalog needs a maintainer's
 * attention. Two kinds of finding, each filed as its own issue in the
 * "fal catalog upkeep" milestone by `scripts/fal-model-check.ts`:
 *
 * - **retiring**: a catalog route fal has deprecated, scheduled to retire,
 *   or stopped listing. The catalog rule says drop it (CONTRIBUTING).
 * - **new-model**: an active endpoint of a guided family that the catalog
 *   doesn't have, published after the guide's newest model.
 *
 * Pure apart from its injected lookups, so it is unit-tested here and the
 * script only adds retries and `gh`.
 */
import { type CatalogData, falRoutes, guideRoutes } from './catalog.js';
import { type LiveModel, liveNotice } from './fal-live.js';
import { type GuideLiveOptions, familyCandidates } from '../guides/live-section.js';

export interface RetiringFinding {
  kind: 'retiring';
  slug: string;
  endpoint: string;
  guide: string | null;
  /** fal no longer lists the endpoint at all. */
  gone: boolean;
  status?: string;
  retiresAt: string | null;
  replacement: string | null;
  notice: string;
}

/**
 * One new model release: its endpoints (fal groups a release's variants,
 * e.g. t2v / i2v / reference, under one group key), filed as one issue.
 */
export interface NewModelFinding {
  kind: 'new-model';
  /** fal's group key, or the endpoint id when it has none. */
  key: string;
  /** The release's name: the words its variants' display names share. */
  name: string;
  endpoints: Array<{
    endpoint: string;
    displayName?: string;
    category?: string;
    publishedAt?: string;
  }>;
  /** The guides whose family it belongs to. */
  guides: string[];
}

/** The leading words every name shares, e.g. "Seedance 2.5 Flash" for its t2v / i2v. */
export function sharedName(names: string[]): string {
  if (names.length === 0) return '';
  const split = names.map((n) => n.split(/\s+/));
  const out: string[] = [];
  for (let i = 0; i < split[0].length; i++) {
    const w = split[0][i];
    if (!split.every((s) => s[i]?.toLowerCase() === w.toLowerCase())) break;
    out.push(w);
  }
  return out.length > 0 ? out.join(' ') : names[0];
}

export type Finding = RetiringFinding | NewModelFinding;

export interface CheckDeps {
  catalog: CatalogData;
  guides: ReadonlyMap<string, GuideLiveOptions>;
  models: (ids: readonly string[]) => Promise<Map<string, LiveModel | null>>;
  search: (opts: { query: string; limit: number }) => Promise<LiveModel[]>;
  now?: Date;
}

export interface CheckResult {
  findings: Finding[];
  /** Lookups that failed: the check is incomplete when this is non-empty. */
  errors: string[];
}

export async function collectFindings(deps: CheckDeps): Promise<CheckResult> {
  const now = deps.now ?? new Date();
  const errors: string[] = [];
  const findings: Finding[] = [];

  const routes = falRoutes(deps.catalog);
  const models = await deps.models(routes.map((r) => r.model));
  const unchecked = routes.filter((r) => !models.has(r.model));
  if (unchecked.length > 0) {
    errors.push(`couldn't look up ${unchecked.length} of ${routes.length} fal routes`);
  }

  const seenRoute = new Set<string>();
  for (const r of routes) {
    if (seenRoute.has(r.model) || !models.has(r.model)) continue;
    seenRoute.add(r.model);
    const m = models.get(r.model) ?? null;
    if (m !== null && m.status === 'active' && !m.retiresAt) continue;
    findings.push({
      kind: 'retiring',
      slug: r.slug,
      endpoint: r.model,
      guide: r.guide,
      gone: m === null,
      ...(m ? { status: m.status } : {}),
      retiresAt: m?.retiresAt ?? null,
      replacement: m?.replacement ?? null,
      notice: m ? liveNotice(m, now) : 'fal no longer lists this endpoint; it is retired.',
    });
  }

  const catalogued = new Set(routes.map((r) => r.model));
  const fresh = new Map<string, NewModelFinding>();
  // One guide at a time: fal's keyless rate limit is low.
  for (const [guide, options] of [...deps.guides].sort(([a], [b]) => a.localeCompare(b))) {
    if (!options.families || options.families.length === 0) continue;
    const guideModels = guideRoutes(deps.catalog, guide)
      .routes.filter((r) => r.provider === 'fal')
      .map((r) => models.get(r.model))
      .filter((m): m is LiveModel => m !== undefined && m !== null);
    if (guideModels.length === 0) continue;
    const { found, failed } = await familyCandidates(
      options.families,
      guideModels,
      catalogued,
      deps.search,
    );
    if (failed)
      errors.push(`couldn't search fal for ${guide}'s family (${options.families.join(', ')})`);
    for (const m of found) {
      const key = m.group ?? m.endpointId;
      const release = fresh.get(key) ?? {
        kind: 'new-model' as const,
        key,
        name: '',
        endpoints: [],
        guides: [],
      };
      fresh.set(key, release);
      if (!release.guides.includes(guide)) release.guides.push(guide);
      if (release.endpoints.some((e) => e.endpoint === m.endpointId)) continue;
      release.endpoints.push({
        endpoint: m.endpointId,
        ...(m.displayName ? { displayName: m.displayName } : {}),
        ...(m.category ? { category: m.category } : {}),
        ...(m.publishedAt ? { publishedAt: m.publishedAt } : {}),
      });
    }
  }
  for (const release of fresh.values()) {
    release.endpoints.sort((a, b) => a.endpoint.localeCompare(b.endpoint));
    release.name = sharedName(release.endpoints.map((e) => e.displayName ?? e.endpoint));
  }
  findings.push(...[...fresh.values()].sort((a, b) => a.name.localeCompare(b.name)));
  return { findings, errors };
}

export interface IssueDraft {
  /** Hidden in the body; how a later run recognises the issue, open or closed. */
  marker: string;
  title: string;
  body: string;
  labels: string[];
}

export const markerFor = (f: Finding): string =>
  `<!-- fal-model-check:${f.kind}:${f.kind === 'retiring' ? f.endpoint : f.key} -->`;

const day = (iso: string | null | undefined): string => (iso ? iso.slice(0, 10) : '');

export function issueFor(f: Finding): IssueDraft {
  const marker = markerFor(f);
  if (f.kind === 'retiring') {
    const what = f.gone
      ? 'fal no longer lists it'
      : f.status !== 'active'
        ? `fal marks it ${f.status}${f.retiresAt ? `, retiring ${day(f.retiresAt)}` : ''}`
        : `fal retires it ${day(f.retiresAt)}`;
    return {
      marker,
      title: `Drop \`${f.slug}\`: ${what}`,
      labels: ['guide-update'],
      body: [
        `**Route:** \`${f.slug}\` → \`${f.endpoint}\``,
        `**Guide:** ${f.guide ? `\`${f.guide}\`` : 'none'}`,
        `**fal says:** ${f.notice}`,
        ...(f.replacement ? [`**fal's replacement:** \`${f.replacement}\``] : []),
        '',
        'The catalog rule (CONTRIBUTING, "fal\'s live catalog") drops a route as soon as fal deprecates it, schedules its retirement or stops listing it.',
        '',
        '- [ ] Remove it from `src/catalog/models.json` (and the seed script, if it is there).',
        '- [ ] If fal names a successor in the same family, check its inputs and price (`fal_model_info`) and swap it in, so the guide keeps a model.',
        "- [ ] Update the guide's prose; delete the guide if no models are left.",
        "- [ ] Add it to the next release's section of `UPGRADING.md`.",
        '',
        '_Filed by the fal model check (`yarn fal:check`)._',
        marker,
      ].join('\n'),
    };
  }
  return {
    marker,
    title: `New fal model: ${f.name}`,
    labels: ['new-model'],
    body: [
      `**Family of:** ${f.guides.map((g) => `\`${g}\``).join(', ')}`,
      '',
      '| Endpoint | Name | Category | Published |',
      '|---|---|---|---|',
      ...f.endpoints.map(
        (e) =>
          `| [\`${e.endpoint}\`](https://fal.ai/models/${e.endpoint}) | ${e.displayName ?? ''} | ${e.category ?? ''} | ${day(e.publishedAt)} |`,
      ),
      '',
      "Published after every model the guide covers, and the catalog doesn't have it.",
      '',
      '- [ ] Decide whether artificer should carry it. If not, close this issue as not planned; the check never reopens a closed issue (a later variant of the same release is not refiled either).',
      "- [ ] If yes: read each endpoint's inputs and price with `fal_model_info`, add the ones worth carrying to `src/catalog/models.json` under the guide, and update the guide where its prompting or inputs differ.",
      '- [ ] If it supersedes a catalogued model, note whether the older one should go.',
      '',
      '_Filed by the fal model check (`yarn fal:check`)._',
      marker,
    ].join('\n'),
  };
}
