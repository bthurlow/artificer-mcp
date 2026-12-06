/**
 * The live "Current models" section every prompt guide ends with. The
 * guide's prose is durable (how to prompt, quirks, when to use); what
 * changes under it (which endpoints fal still serves, their prices, their
 * option ranges, newer versions) is read from fal at call time, so a guide
 * can't advertise a retired model or a stale price.
 */
import { type GuideRoute, guideRoutes, loadCatalog } from '../catalog/catalog.js';
import {
  type LiveModel,
  type LivePrice,
  formatPrice,
  getLiveModels,
  getLivePrices,
  getModelSchemas,
  lastLiveError,
  liveEnabled,
  liveNotice,
  searchLiveModels,
} from '../catalog/fal-live.js';
import { type InputParam, describeInputs } from '../catalog/openapi-keys.js';

export interface GuideLiveOptions {
  /**
   * Endpoint-id fragments naming this guide's model family, e.g. `vidu` or
   * `kling-video/ai-avatar`. fal is searched for each, and active endpoints
   * that contain it, share a category with the guide's models and aren't
   * in artificer's catalog, published after the guide's newest model, are
   * listed as newer versions. Leave
   * unset for guides that group unrelated vendors.
   */
  families?: string[];
}

export interface LiveDeps {
  catalog?: typeof loadCatalog;
  models?: typeof getLiveModels;
  prices?: typeof getLivePrices;
  schemas?: typeof getModelSchemas;
  search?: typeof searchLiveModels;
  now?: Date;
}

/** Inputs worth a glance when picking a route: its output shape and length. */
const OPTION_KEYS = [
  'duration',
  'resolution',
  'aspect_ratio',
  'image_size',
  'video_size',
  'num_frames',
  'generate_audio',
];
const MAX_ENUM = 8;
const MAX_CANDIDATES = 10;

const fmtValue = (v: unknown): string => (typeof v === 'string' ? v : JSON.stringify(v));

/** One input as a short phrase, e.g. `duration 5, 10 (default 5)`. */
export function formatOption(p: InputParam): string | null {
  let range = '';
  if (p.enum && p.enum.length > 0) {
    const shown = p.enum.slice(0, MAX_ENUM).map(fmtValue).join(', ');
    range = p.enum.length > MAX_ENUM ? `${shown}, …` : shown;
  } else if (p.minimum !== undefined || p.maximum !== undefined) {
    range = `${p.minimum ?? '…'}–${p.maximum ?? '…'}`;
  } else if (p.type === 'boolean') {
    range = 'on/off';
  }
  const def = p.default !== undefined ? ` (default ${fmtValue(p.default)})` : '';
  if (!range && !def) return null;
  return `${p.name} ${range}${def}`.replace(/\s+/g, ' ').trim();
}

function optionsCell(schema: unknown): string {
  const inputs = describeInputs(schema);
  if (!inputs) return '';
  return inputs
    .filter((p) => OPTION_KEYS.includes(p.name))
    .map(formatOption)
    .filter((s): s is string => s !== null)
    .join('; ');
}

const cell = (s: string): string => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');

function statusCell(m: LiveModel | null | undefined): string {
  if (m === undefined) return 'unknown';
  if (m === null) return '**retired** (fal no longer lists it)';
  if (m.status !== 'active') return `**${m.status}**`;
  if (m.retiresAt) return `active, **retires ${m.retiresAt.slice(0, 10)}**`;
  return 'active';
}

function priceCell(p: LivePrice | null | undefined): string {
  if (p) return formatPrice(p);
  return process.env['FAL_KEY'] ? 'n/a' : 'set FAL_KEY';
}

/**
 * Newer models of a guide's family: active fal endpoints that contain one
 * of the family fragments, share a category with the guide's listed models,
 * aren't catalogued, and were published after the newest of the guide's
 * models. The date cut keeps out old versions the catalog skipped on
 * purpose (MiniMax Music 1.5 next to our 2.6). Shared with the model check
 * (`scripts/fal-model-check.ts`).
 */
export async function familyCandidates(
  families: string[],
  guideModels: LiveModel[],
  catalogued: Set<string>,
  search: (opts: { query: string; limit: number }) => Promise<LiveModel[]>,
): Promise<{ found: LiveModel[]; failed: boolean }> {
  const categories = new Set(
    guideModels.map((m) => m.category).filter((c): c is string => c !== undefined),
  );
  const dates = guideModels
    .map((m) => m.publishedAt)
    .filter((d): d is string => d !== undefined)
    .map((d) => Date.parse(d))
    .filter((t) => !Number.isNaN(t));
  const cutoff = dates.length > 0 ? Math.max(...dates) : undefined;
  const isNewer = (m: LiveModel): boolean =>
    cutoff === undefined || m.publishedAt === undefined || Date.parse(m.publishedAt) > cutoff;
  const results = await Promise.allSettled(
    families.map((f) => search({ query: f.replace(/[/-]+/g, ' '), limit: 50 })),
  );
  const seen = new Map<string, LiveModel>();
  let failed = false;
  results.forEach((r, i) => {
    if (r.status === 'rejected') {
      failed = true;
      return;
    }
    const fragment = families[i].toLowerCase();
    for (const m of r.value) {
      if (
        m.status === 'active' &&
        m.endpointId.toLowerCase().includes(fragment) &&
        !catalogued.has(m.endpointId) &&
        (categories.size === 0 || (m.category !== undefined && categories.has(m.category))) &&
        isNewer(m)
      ) {
        seen.set(m.endpointId, m);
      }
    }
  });
  const found = [...seen.values()].sort((a, b) => a.endpointId.localeCompare(b.endpointId));
  return { found, failed };
}

function otherRoutesLines(routes: GuideRoute[]): string[] {
  const other = routes.filter((r) => r.provider !== 'fal');
  if (other.length === 0) return [];
  return [
    '',
    'Through other providers (not checked live):',
    ...other.map((r) => `- \`${r.slug}\`: ${r.provider}, \`${r.tool}\` with model \`${r.model}\``),
  ];
}

/**
 * The guide's "Current models" section, as markdown. Never throws: when
 * fal can't be reached it says so and points at `model_catalog`.
 */
export async function currentModelsSection(
  guide: string,
  options: GuideLiveOptions = {},
  deps: LiveDeps = {},
): Promise<string> {
  const load = await (deps.catalog ?? loadCatalog)();
  if (!load.ok) return '';
  const { routes, catalogued } = guideRoutes(load.data, guide);
  if (routes.length === 0) return '';
  const head = ['## Current models (live from fal)', ''];
  const fal = routes.filter((r) => r.provider === 'fal');
  if (fal.length === 0) return '';

  const ids = fal.map((r) => r.model);
  if (!liveEnabled()) {
    return [
      ...head,
      'Live lookups are off (`ARTIFICER_FAL_LIVE=off`), so status and prices are not shown. `model_catalog` lists these routes.',
      ...otherRoutesLines(routes),
    ].join('\n');
  }

  const now = deps.now ?? new Date();
  const [models, prices] = await Promise.all([
    (deps.models ?? getLiveModels)(ids),
    (deps.prices ?? getLivePrices)(ids),
  ]);
  if (models.size === 0) {
    return [
      ...head,
      `Couldn't reach fal's catalog (${lastLiveError() ?? 'unknown error'}), so status and prices are not shown. Check a model with \`fal_model_info\` before relying on it.`,
      ...otherRoutesLines(routes),
    ].join('\n');
  }

  const listed = ids.filter((id) => {
    const m = models.get(id);
    return m !== undefined && m !== null;
  });
  const guideModels = listed.map((id) => models.get(id) as LiveModel);
  const [schemas, family] = await Promise.all([
    (deps.schemas ?? getModelSchemas)(listed).catch(() => new Map<string, unknown>()),
    options.families && options.families.length > 0
      ? familyCandidates(options.families, guideModels, catalogued, deps.search ?? searchLiveModels)
      : Promise.resolve({ found: [] as LiveModel[], failed: false }),
  ]);

  const out = [...head];
  const warnings: string[] = [];
  for (const r of fal) {
    const m = models.get(r.model);
    if (m === null) {
      warnings.push(
        `- \`${r.slug}\` (\`${r.model}\`): fal no longer lists it; it is retired. Don't use it.`,
      );
    } else if (m && (m.status !== 'active' || m.retiresAt)) {
      warnings.push(`- \`${r.slug}\` (\`${r.model}\`): ${liveNotice(m, now)}`);
    }
  }
  if (warnings.length > 0) {
    out.push(
      '**Retirement warnings.** Prefer another model below; anything this guide says about these is going stale.',
      ...warnings,
      '',
    );
  }

  out.push(
    'Status, prices and options come from fal now and override any figure in the guide above. `fal_model_info` with a slug or endpoint shows every input.',
    '',
    '| Slug | Endpoint | Status | Price | Options |',
    '|------|----------|--------|-------|---------|',
  );
  for (const r of fal) {
    const m = models.get(r.model);
    out.push(
      `| \`${r.slug}\` | \`${r.model}\` | ${statusCell(m)} | ${priceCell(prices.get(r.model))} | ${cell(optionsCell(schemas.get(r.model)))} |`,
    );
  }
  const unfetched = listed.filter((id) => !schemas.has(id)).length;
  if (unfetched > 0) {
    out.push(
      '',
      `Options couldn't be read for ${unfetched} of these just now${lastLiveError() ? ` (${lastLiveError()})` : ''}.`,
    );
  }

  if (family.found.length > 0) {
    const shown = family.found.slice(0, MAX_CANDIDATES);
    out.push(
      '',
      `**Newer on fal, not in artificer's catalog** (${family.found.length}): models of this family published after the newest one above. This guide hasn't been checked against them; look one up with \`fal_model_info\`, and run it through \`${fal[0].tool}\` with \`model\` set to its endpoint id.`,
      ...shown.map((m) => `- \`${m.endpointId}\`${m.displayName ? `: ${m.displayName}` : ''}`),
    );
    if (family.found.length > shown.length) {
      out.push(
        `- …and ${family.found.length - shown.length} more (\`fal_model_info\` with a query).`,
      );
    }
  } else if (family.failed) {
    out.push('', "Couldn't search fal for newer versions of this family just now.");
  }

  out.push(...otherRoutesLines(routes));
  return out.join('\n');
}
