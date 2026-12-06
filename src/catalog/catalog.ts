import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerTool } from '../utils/register.js';
import { isToolRegistered } from './tool-registry.js';
import {
  type LiveModel,
  type LivePrice,
  formatPrice,
  getLiveModels,
  getLivePrices,
  getModelSchema,
  lastLiveError,
  liveEnabled,
  liveNotice,
  searchLiveModels,
} from './fal-live.js';
import { describeInputs } from './openapi-keys.js';

const CAPABILITIES = [
  'video',
  'image',
  'music',
  'speech',
  'audio',
  'safety',
  'transcription',
] as const;
type Capability = (typeof CAPABILITIES)[number];

interface AccessRoute {
  provider: string;
  tool: string;
  model: string;
  cost: string;
  key_env_var: string;
  stub: boolean;
  /**
   * Upstream retirement notice, verbatim, when the provider has deprecated
   * this endpoint. Its presence — not its text — is the signal.
   *
   * The dangerous case is not a route that 404s; that fails loudly. It is a
   * route that still returns 200 while silently serving a *different* model
   * than the one the catalog named. Advertising that route as a normal
   * choice would make the catalog complicit in exactly the hidden routing
   * this server exists to avoid, so deprecated routes are treated as
   * unavailable and hidden unless the caller asks for everything.
   *
   * `cost` on a deprecated route is the last price observed before
   * retirement and is no longer authoritative — billing follows whatever
   * model the provider redirects to.
   */
  deprecated?: string;
  /** Current unit price from fal's pricing API, e.g. "$0.05 per image". Live only. */
  price?: string;
}

/**
 * fal's live view of the catalog's routes, from `fal-live.ts`. A model id
 * mapped to `null` is one fal no longer lists; an id absent from the map
 * was not looked up (or the lookup failed) and keeps its static data.
 */
export interface LiveOverlay {
  models: Map<string, LiveModel | null>;
  prices: Map<string, LivePrice | null>;
  now?: Date;
}

/**
 * Whether a music model can produce sung vocals. Set on `music.*` entries
 * only — the sub-class says what a model is *for*, this says what it *can
 * do*, and the two differ (Lyria 3 sits in `music.general` but sings).
 * Omitted on non-music capabilities.
 */
type VocalCapability = 'vocal_capable' | 'instrumental_only';

interface CatalogEntry {
  slug: string;
  prompt_guide: string | null;
  vocals?: VocalCapability;
  access_routes: AccessRoute[];
}

export type CatalogData = {
  $schema_version?: string;
  notes?: string;
} & Partial<Record<Capability, Record<string, CatalogEntry[]>>>;

type CatalogLoad = { ok: true; data: CatalogData } | { ok: false; error: string };

let cachedLoad: CatalogLoad | null = null;

const __dirname = dirname(fileURLToPath(import.meta.url));
const DEFAULT_MODELS_PATH = resolve(__dirname, 'models.json');

/**
 * Read `models.json` exactly once per process and cache the result (parsed
 * or error). Env-filter and tool-registration-filter are re-run per call
 * against the cached data — they depend on `process.env` and the
 * registry, both of which can change, but the static JSON does not.
 *
 * Exported for tests so they can pin a fixture path and reset the cache.
 */
export async function loadCatalog(path: string = DEFAULT_MODELS_PATH): Promise<CatalogLoad> {
  if (cachedLoad) return cachedLoad;
  try {
    const text = await readFile(path, 'utf8');
    const data = JSON.parse(text) as CatalogData;
    cachedLoad = { ok: true, data };
  } catch (err) {
    cachedLoad = {
      ok: false,
      error: `Failed to load models.json from ${path}: ${
        err instanceof Error ? err.message : String(err)
      }`,
    };
  }
  return cachedLoad;
}

/** Test-only cache reset. Not exported from src/catalog/index.ts. */
export function __resetCatalogCacheForTests(): void {
  cachedLoad = null;
}

interface FilterOptions {
  capability?: Capability;
  includeUnavailable: boolean;
  /** Override for tests. Real runtime uses the module-level registry. */
  isToolRegisteredFn?: (name: string) => boolean;
  /** Override for tests. Real runtime reads `process.env`. */
  env?: NodeJS.ProcessEnv;
  /** fal's live status and prices, when the lookup succeeded. */
  live?: LiveOverlay;
}

/**
 * A fal route with fal's live status and price applied. A model fal marks
 * anything but active, schedules to retire, or no longer lists, becomes
 * deprecated with fal's own notice, so the usual filter hides it.
 */
export function applyLive(route: AccessRoute, live: LiveOverlay | undefined): AccessRoute {
  if (!live || route.provider !== 'fal') return route;
  const out: AccessRoute = { ...route };
  if (live.models.has(route.model)) {
    const m = live.models.get(route.model) ?? null;
    if (m === null) {
      out.deprecated = 'fal no longer lists this endpoint; it is retired.';
    } else if (m.status !== 'active' || m.retiresAt) {
      // A scheduled retirement counts too: the route is on its way out, and
      // dropping it early keeps callers ahead of the cut-off.
      out.deprecated = liveNotice(m, live.now);
    }
  }
  const price = live.prices.get(route.model);
  if (price) out.price = formatPrice(price);
  return out;
}

interface FilteredCatalog {
  [cap: string]: Record<
    string,
    Array<CatalogEntry & { access_routes: Array<AccessRoute & { available: boolean }> }>
  >;
}

type CatalogResponse = FilteredCatalog;

/**
 * Apply env-key and runtime-tool-registration filters to the static catalog.
 *
 * Rules:
 *  - A route is `available` iff its `key_env_var` is set in env AND its
 *    `tool` is present in the tool registry AND `stub` is false AND it
 *    carries no `deprecated` notice.
 *  - By default (include_unavailable=false), routes that fail any check
 *    are dropped from the response AND entries with zero remaining
 *    routes are dropped with them.
 *  - With include_unavailable=true, every route is returned, each with
 *    a boolean `available` flag so the caller can see what's missing.
 *  - If capability is set, only that capability is returned.
 */
export function filterCatalog(
  data: CatalogData,
  opts: FilterOptions,
): { catalog: CatalogResponse; warnings: string[] } {
  const env = opts.env ?? process.env;
  const isRegistered = opts.isToolRegisteredFn ?? isToolRegistered;
  const warnings: string[] = [];
  const result: CatalogResponse = {};

  const capsToInclude = opts.capability ? [opts.capability] : CAPABILITIES;

  for (const cap of capsToInclude) {
    const capData = data[cap];
    if (!capData) continue;

    const filteredCap: Record<
      string,
      Array<CatalogEntry & { access_routes: Array<AccessRoute & { available: boolean }> }>
    > = {};

    for (const [subClass, entries] of Object.entries(capData)) {
      const filteredEntries: Array<
        CatalogEntry & { access_routes: Array<AccessRoute & { available: boolean }> }
      > = [];

      for (const entry of entries) {
        const routesWithAvailability = entry.access_routes.map((staticRoute) => {
          const route = applyLive(staticRoute, opts.live);
          const keyValue = env[route.key_env_var];
          const hasKey = typeof keyValue === 'string' && keyValue.length > 0;
          const toolExists = isRegistered(route.tool);
          const available = hasKey && toolExists && !route.stub && !route.deprecated;
          if (!toolExists && !route.stub) {
            warnings.push(
              `Catalog entry ${entry.slug} route points at unregistered tool "${route.tool}" ` +
                `but is not marked stub. Check registration order.`,
            );
          }
          return { ...route, available };
        });

        const visibleRoutes = opts.includeUnavailable
          ? routesWithAvailability
          : routesWithAvailability.filter((r) => r.available);

        if (visibleRoutes.length === 0) continue;

        filteredEntries.push({
          slug: entry.slug,
          prompt_guide: entry.prompt_guide,
          ...(entry.vocals ? { vocals: entry.vocals } : {}),
          access_routes: visibleRoutes,
        });
      }

      if (filteredEntries.length > 0) {
        filteredCap[subClass] = filteredEntries;
      }
    }

    if (Object.keys(filteredCap).length > 0) {
      result[cap] = filteredCap;
    }
  }

  return { catalog: result, warnings };
}

/** Every fal wire model id in the catalog (one capability, or all). */
export function collectFalModels(data: CatalogData, capability?: Capability): string[] {
  const ids = new Set<string>();
  for (const cap of capability ? [capability] : CAPABILITIES) {
    for (const entries of Object.values(data[cap] ?? {})) {
      for (const e of entries) {
        for (const r of e.access_routes) if (r.provider === 'fal') ids.add(r.model);
      }
    }
  }
  return [...ids];
}

/** Every fal route in the catalog with its slug and prompt guide, in catalog order. */
export function falRoutes(
  data: CatalogData,
): Array<{ slug: string; model: string; guide: string | null }> {
  const out: Array<{ slug: string; model: string; guide: string | null }> = [];
  for (const cap of CAPABILITIES) {
    for (const entries of Object.values(data[cap] ?? {})) {
      for (const e of entries) {
        for (const r of e.access_routes) {
          if (r.provider === 'fal')
            out.push({ slug: e.slug, model: r.model, guide: e.prompt_guide });
        }
      }
    }
  }
  return out;
}

const catalogSchema = z.object({
  capability: z
    .enum(CAPABILITIES)
    .optional()
    .describe(
      'Optional filter — restrict the response to a single capability (video, image, music, speech, audio, safety, transcription). `audio` holds audio-processing models such as stem separation.',
    ),
  include_unavailable: z
    .boolean()
    .default(false)
    .describe(
      'If true, include routes whose API keys are not configured, whose transport tool is not yet registered (Phase 4+ image, Phase 5+ music/speech, Phase 3 safety), that are marked stub, or that the provider has deprecated. Each route carries an `available` boolean so callers can see what is missing, and deprecated routes carry a `deprecated` notice explaining what they now redirect to. Default false.',
    ),
});

export interface ModelCatalogParams {
  capability?: Capability;
  include_unavailable: boolean;
}

export function registerCatalogTools(server: McpServer): void {
  registerTool<ModelCatalogParams>(
    server,
    'model_catalog',
    "List available media-generation models grouped by capability and sub-class. Returns logical model slugs, prompt guide tool names, and access routes (provider + transport tool + wire-level model id + cost, plus `price` from fal's live pricing when FAL_KEY is set). Music entries also carry `vocals` (\"vocal_capable\" or \"instrumental_only\") — the sub-class says what a model is for, `vocals` says whether it can sing. Call this first when you need to pick a model for a task; then call the relevant prompt_guide, then the access route's transport tool. fal routes are checked against fal's live catalog: any fal marks deprecated, schedules to retire or no longer lists is excluded (deprecated routes often silently serve a different model). Use `include_unavailable: true` to see those, with fal's notice, plus models whose API keys aren't configured. For a fal model not listed here, use `fal_model_info` to search fal's full catalog; any fal endpoint runs through the transport tools.",
    catalogSchema.shape,
    async ({ capability, include_unavailable }) => {
      const load = await loadCatalog();
      if (!load.ok) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({ error: 'catalog_unavailable', detail: load.error }, null, 2),
            },
          ],
        };
      }

      const falIds = collectFalModels(load.data, capability);
      const [models, prices] = await Promise.all([getLiveModels(falIds), getLivePrices(falIds)]);
      const checked = falIds.length > 0 && falIds.every((id) => models.has(id));
      const { catalog, warnings } = filterCatalog(load.data, {
        capability,
        includeUnavailable: include_unavailable,
        live: { models, prices },
      });
      if (falIds.length > 0 && !checked) {
        warnings.push(
          liveEnabled()
            ? `Couldn't reach fal's live catalog (${lastLiveError() ?? 'unknown error'}), so fal routes show their last synced status. A route fal has since deprecated may still be listed.`
            : 'Live fal lookups are off (ARTIFICER_FAL_LIVE=off), so fal routes show their last synced status.',
        );
      }

      const hasAnyKey = ['FAL_KEY', 'GOOGLE_API_KEY'].some((k) => {
        const v = process.env[k];
        return typeof v === 'string' && v.length > 0;
      });
      const finalWarnings = [...warnings];
      if (!hasAnyKey && !include_unavailable) {
        finalWarnings.push(
          'No API keys configured. Set FAL_KEY and/or GOOGLE_API_KEY to unlock models, or call with include_unavailable:true to see the full catalog.',
        );
      }

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              finalWarnings.length > 0 ? { ...catalog, warnings: finalWarnings } : catalog,
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  registerTool<FalModelInfoParams>(
    server,
    'fal_model_info',
    "Look up fal models in fal's live catalog. With `model` (a fal endpoint id, or a catalog slug from model_catalog): its status (active / deprecated), retirement date and replacement if fal has announced them, description, current price (needs FAL_KEY), every input parameter from its live schema (type, required, default, allowed values, range), and the catalog slug and prompt guide if artificer has one. With `query` and/or `category`: search fal's whole catalog, including models artificer hasn't catalogued, each marked with its catalog slug and guide when there is one. Any active fal endpoint runs through the fal transport tools (fal_generate_image / _video / _music / _speech …) with `model` set to its endpoint id. No generation, no cost.",
    falModelInfoSchema.shape,
    async (params) => ({
      content: [{ type: 'text', text: JSON.stringify(await falModelInfo(params), null, 2) }],
    }),
  );
}

const falModelInfoSchema = z.object({
  model: z
    .string()
    .min(1)
    .optional()
    .describe(
      'A fal endpoint id (e.g. "kling/v4/image-to-video") or a catalog slug (e.g. "kling-3-pro-i2v").',
    ),
  query: z
    .string()
    .min(1)
    .optional()
    .describe(
      'Search fal\'s catalog by model name or task, e.g. "kling", "upscale video", "text to speech".',
    ),
  category: z
    .string()
    .min(1)
    .optional()
    .describe(
      'fal category to search within: text-to-image, image-to-image, text-to-video, image-to-video, video-to-video, text-to-speech, speech-to-text, text-to-audio, audio-to-video, …',
    ),
  limit: z.number().int().min(1).max(100).default(20).describe('Most search results to return.'),
});

/** One catalog route a prompt guide covers. */
export interface GuideRoute {
  slug: string;
  capability: string;
  provider: string;
  tool: string;
  model: string;
}

/**
 * The routes whose entries name this prompt guide, in catalog order, and
 * every fal endpoint id the catalog holds (under any guide).
 */
export function guideRoutes(
  data: CatalogData,
  guide: string,
): { routes: GuideRoute[]; catalogued: Set<string> } {
  const routes: GuideRoute[] = [];
  const catalogued = new Set<string>();
  for (const cap of CAPABILITIES) {
    for (const entries of Object.values(data[cap] ?? {})) {
      for (const e of entries) {
        for (const r of e.access_routes) {
          if (r.provider === 'fal') catalogued.add(r.model);
          if (e.prompt_guide === guide) {
            routes.push({
              slug: e.slug,
              capability: cap,
              provider: r.provider,
              tool: r.tool,
              model: r.model,
            });
          }
        }
      }
    }
  }
  return { routes, catalogued };
}

export interface FalModelInfoParams {
  model?: string;
  query?: string;
  category?: string;
  limit: number;
}

interface CatalogRef {
  slug: string;
  capability: string;
  sub_class: string;
  prompt_guide: string | null;
}

/** Catalog entries by fal endpoint id, and endpoint ids by slug. */
function indexCatalog(data: CatalogData | undefined): {
  byModel: Map<string, CatalogRef[]>;
  bySlug: Map<string, string>;
} {
  const byModel = new Map<string, CatalogRef[]>();
  const bySlug = new Map<string, string>();
  for (const cap of CAPABILITIES) {
    for (const [sub, entries] of Object.entries(data?.[cap] ?? {})) {
      for (const e of entries) {
        for (const r of e.access_routes) {
          if (r.provider !== 'fal') continue;
          const ref = {
            slug: e.slug,
            capability: cap,
            sub_class: sub,
            prompt_guide: e.prompt_guide,
          };
          byModel.set(r.model, [...(byModel.get(r.model) ?? []), ref]);
          if (!bySlug.has(e.slug)) bySlug.set(e.slug, r.model);
        }
      }
    }
  }
  return { byModel, bySlug };
}

/** The `fal_model_info` result. Exported for unit testing. */
export async function falModelInfo(
  params: FalModelInfoParams,
  deps: {
    models?: typeof getLiveModels;
    prices?: typeof getLivePrices;
    schema?: (id: string) => Promise<unknown>;
    search?: typeof searchLiveModels;
    catalog?: () => Promise<CatalogLoad>;
  } = {},
): Promise<Record<string, unknown>> {
  const load = await (deps.catalog ?? loadCatalog)();
  const { byModel, bySlug } = indexCatalog(load.ok ? load.data : undefined);

  if (params.model) {
    if (params.query || params.category) {
      throw new Error('fal_model_info: pass `model`, or `query` / `category` to search, not both.');
    }
    const id = bySlug.get(params.model) ?? params.model;
    const [models, prices, schema] = await Promise.all([
      (deps.models ?? getLiveModels)([id]),
      (deps.prices ?? getLivePrices)([id]),
      (deps.schema ?? getModelSchema)(id),
    ]);
    if (!models.has(id)) {
      throw new Error(
        `fal_model_info: couldn't reach fal's catalog to look up ${id}: ${liveEnabled() ? (lastLiveError() ?? 'unknown error') : 'live lookups are off (ARTIFICER_FAL_LIVE=off)'}.`,
      );
    }
    const m = models.get(id);
    const inCatalog = byModel.get(id) ?? null;
    if (!m) {
      return {
        endpoint_id: id,
        found: false,
        detail: inCatalog
          ? 'fal no longer lists this endpoint; it is retired. Pick another model with model_catalog.'
          : 'No fal model has this endpoint id. Search with `query` to find the right id.',
        in_catalog: inCatalog,
      };
    }
    const price = prices.get(id);
    return {
      endpoint_id: m.endpointId,
      display_name: m.displayName,
      category: m.category,
      status: m.status,
      ...(m.status !== 'active' || m.retiresAt ? { notice: liveNotice(m) } : {}),
      retires_at: m.retiresAt,
      replacement: m.replacement,
      description: m.description,
      price: price
        ? formatPrice(price)
        : process.env['FAL_KEY']
          ? 'unavailable'
          : 'set FAL_KEY to see prices',
      in_catalog: inCatalog,
      inputs: describeInputs(schema) ?? 'live schema unavailable',
    };
  }

  if (!params.query && !params.category) {
    throw new Error(
      'fal_model_info: pass `model` to look one up, or `query` / `category` to search.',
    );
  }
  const found = await (deps.search ?? searchLiveModels)({
    query: params.query,
    category: params.category,
    limit: params.limit,
  });
  return {
    results: found.map((m) => ({
      endpoint_id: m.endpointId,
      display_name: m.displayName,
      category: m.category,
      status: m.status,
      ...(m.retiresAt ? { retires_at: m.retiresAt } : {}),
      description: m.description,
      in_catalog: byModel.get(m.endpointId) ?? null,
    })),
    note: "fal's search order is relevance (with a query) or trending; it is not a quality ranking. Results with in_catalog have a prompt guide in artificer.",
  };
}
