/**
 * Live view of fal's model catalog, through fal's Platform APIs:
 *
 * - `GET https://api.fal.ai/v1/models` — find models by endpoint id (up to
 *   50 per call), or search by free text and category. Each model carries
 *   `metadata.status` ("active" or "deprecated"), `retires_at` and
 *   `replacement`, and, with `expand=openapi-3.0`, its full OpenAPI schema.
 *   No key is needed; one raises the rate limit.
 * - `GET https://api.fal.ai/v1/models/pricing` — unit price per endpoint.
 *   Needs `FAL_KEY`.
 *
 * This replaced the committed spec snapshots (`src/catalog/fal-specs/`) and
 * the weekly drift scan. The snapshots went stale between scans, and fal's
 * own status field was ahead of them: on 2026-12-06 it listed 34 of our
 * routes as deprecated while the scan had flagged 3.
 *
 * Everything here is best-effort. A failed lookup (offline, timeout, rate
 * limit, fal outage) returns nothing, and callers fall back to the static
 * catalog. Results are cached in memory for an hour.
 *
 * `ARTIFICER_FAL_LIVE=off` disables every lookup (the unit tests set it).
 */

const API = 'https://api.fal.ai/v1';
const TIMEOUT_MS = 10_000;
const TTL_MS = 60 * 60 * 1000;
/** Most endpoint ids per find call; fal's limit. */
const FIND_BATCH = 50;
/** With `expand=openapi-3.0`, fal returns at most 10 models per page. */
const EXPANDED_PAGE = 10;

export interface LiveModel {
  endpointId: string;
  displayName?: string;
  category?: string;
  description?: string;
  /** fal's lifecycle status: "active", "deprecated", … */
  status: string;
  /** When fal published the endpoint (ISO), if it says. */
  publishedAt?: string;
  /** fal's group key for variants of one model release (e.g. "sd25flash"), if any. */
  group?: string;
  /** ISO date fal retires (or retired) the endpoint, if announced. */
  retiresAt: string | null;
  /** The endpoint fal re-routes to, if it names one. */
  replacement: string | null;
}

export interface LivePrice {
  unitPrice: number;
  unit: string;
  currency: string;
}

interface Cached<T> {
  at: number;
  value: T;
}

const modelCache = new Map<string, Cached<LiveModel | null>>();
const schemaCache = new Map<string, Cached<unknown>>();
const priceCache = new Map<string, Cached<LivePrice | null>>();

export function liveEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return (env['ARTIFICER_FAL_LIVE'] ?? '').toLowerCase() !== 'off';
}

function fresh<T>(entry: Cached<T> | undefined): entry is Cached<T> {
  return entry !== undefined && Date.now() - entry.at < TTL_MS;
}

function authHeaders(): Record<string, string> {
  const key = process.env['FAL_KEY'];
  return key ? { Authorization: `Key ${key}` } : {};
}

let lastError: string | null = null;

/**
 * Why the most recent live lookup failed, or `null` if it succeeded. Lets a
 * caller say "fal rate-limited us" instead of a bare "couldn't reach fal".
 */
export function lastLiveError(): string | null {
  return lastError;
}

function noteError(err: unknown): void {
  lastError = err instanceof Error ? err.message : String(err);
}

/** An HTTP failure from fal's catalog API, keeping its status. */
class FalApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const isNotFound = (err: unknown): boolean => err instanceof FalApiError && err.status === 404;

async function getJson(url: string): Promise<Record<string, unknown>> {
  const res = await fetch(url, {
    headers: { Accept: 'application/json', ...authHeaders() },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) {
    const hint =
      res.status === 429 && !process.env['FAL_KEY']
        ? ' (rate limited; keyless lookups have a low limit, set FAL_KEY for a higher one)'
        : res.status === 429
          ? ' (rate limited; try again shortly)'
          : '';
    throw new FalApiError(
      res.status,
      `fal catalog API: HTTP ${res.status} for ${url.split('?')[0]}${hint}`,
    );
  }
  return (await res.json()) as Record<string, unknown>;
}

/** Split ids into batches of FIND_BATCH. */
function batches(ids: readonly string[]): string[][] {
  const out: string[][] = [];
  for (let i = 0; i < ids.length; i += FIND_BATCH) out.push(ids.slice(i, i + FIND_BATCH));
  return out;
}

/**
 * Run one lookup per batch in parallel. A failed batch is skipped (its ids
 * stay unresolved) and its error noted; the others still count.
 */
async function eachBatch(
  ids: readonly string[],
  run: (batch: string[]) => Promise<void>,
): Promise<void> {
  const results = await Promise.allSettled(batches(ids).map(run));
  const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
  if (failed) noteError(failed.reason);
  else lastError = null;
}

interface RawModel {
  endpoint_id?: string;
  metadata?: {
    display_name?: string;
    category?: string;
    description?: string;
    status?: string;
    date?: string;
    group?: { key?: string };
  };
  retires_at?: string | null;
  replacement?: string | { endpoint_id?: string } | null;
  openapi?: unknown;
}

/** Normalise one model from the API. Exported for unit testing. */
export function toLiveModel(raw: RawModel): LiveModel | null {
  if (!raw.endpoint_id) return null;
  const rep = raw.replacement;
  return {
    endpointId: raw.endpoint_id,
    displayName: raw.metadata?.display_name,
    category: raw.metadata?.category,
    description: raw.metadata?.description,
    status: raw.metadata?.status ?? 'unknown',
    ...(raw.metadata?.date ? { publishedAt: raw.metadata.date } : {}),
    ...(raw.metadata?.group?.key ? { group: raw.metadata.group.key } : {}),
    retiresAt: raw.retires_at ?? null,
    replacement: typeof rep === 'string' ? rep : (rep?.endpoint_id ?? null),
  };
}

function idQuery(ids: readonly string[]): string {
  return ids.map((id) => `endpoint_id=${encodeURIComponent(id)}`).join('&');
}

/** Every page of a find call, following `next_cursor`. */
async function findPages(ids: readonly string[], expand: boolean): Promise<RawModel[]> {
  const models: RawModel[] = [];
  let cursor: string | null = null;
  do {
    const params: string[] = [idQuery(ids)];
    if (expand) params.push('expand=openapi-3.0', `limit=${EXPANDED_PAGE}`);
    if (cursor) params.push(`cursor=${encodeURIComponent(cursor)}`);
    const body = await getJson(`${API}/models?${params.join('&')}`);
    models.push(...((body['models'] as RawModel[] | undefined) ?? []));
    cursor = (body['next_cursor'] as string | null | undefined) ?? null;
  } while (cursor);
  return models;
}

/**
 * Look up one batch. fal answers 404 when it lists none of the requested
 * ids (it does for a single retired id), so a 404 marks a single id as not
 * listed and splits a larger batch in half until the unlisted ids are
 * isolated. Any other failure propagates.
 */
async function findBatch(batch: readonly string[]): Promise<Map<string, LiveModel | null>> {
  const out = new Map<string, LiveModel | null>();
  try {
    const found = new Map<string, LiveModel>();
    for (const raw of await findPages(batch, false)) {
      const m = toLiveModel(raw);
      if (m) found.set(m.endpointId, m);
    }
    for (const id of batch) out.set(id, found.get(id) ?? null);
  } catch (err) {
    if (!isNotFound(err)) throw err;
    if (batch.length === 1) {
      out.set(batch[0], null);
    } else {
      const mid = Math.ceil(batch.length / 2);
      const [a, b] = await Promise.all([
        findBatch(batch.slice(0, mid)),
        findBatch(batch.slice(mid)),
      ]);
      for (const [id, v] of [...a, ...b]) out.set(id, v);
    }
  }
  return out;
}

/**
 * Status and metadata for these endpoint ids. An id fal doesn't list maps
 * to `null` (gone from the catalog). Returns an empty map when the lookup
 * fails or live lookups are off, so callers can't mistake "unknown" for
 * "gone".
 */
export async function getLiveModels(
  ids: readonly string[],
): Promise<Map<string, LiveModel | null>> {
  const out = new Map<string, LiveModel | null>();
  if (!liveEnabled()) return out;
  const todo: string[] = [];
  for (const id of new Set(ids)) {
    const hit = modelCache.get(id);
    if (fresh(hit)) out.set(id, hit.value);
    else todo.push(id);
  }
  // Partial results are still true; anything unfetched stays absent.
  await eachBatch(todo, async (batch) => {
    for (const [id, value] of await findBatch(batch)) {
      modelCache.set(id, { at: Date.now(), value });
      out.set(id, value);
    }
  });
  return out;
}

/**
 * One model's OpenAPI 3.0 document, or `undefined` if it can't be fetched
 * (unknown model, offline, live lookups off).
 */
export async function getModelSchema(id: string): Promise<unknown> {
  if (!liveEnabled()) return undefined;
  const hit = schemaCache.get(id);
  if (fresh(hit)) return hit.value;
  try {
    const [raw] = await findPages([id], true);
    const doc = raw?.endpoint_id === id ? raw.openapi : undefined;
    schemaCache.set(id, { at: Date.now(), value: doc });
    lastError = null;
    return doc;
  } catch (err) {
    if (isNotFound(err)) {
      schemaCache.set(id, { at: Date.now(), value: undefined });
      lastError = null;
    } else {
      noteError(err);
    }
    return undefined;
  }
}

/**
 * OpenAPI documents for several endpoints, paged 10 at a time. Pass only
 * ids fal lists (from `getLiveModels`): one unlisted id 404s its whole
 * batch. A batch that fails leaves its ids absent.
 */
export async function getModelSchemas(ids: readonly string[]): Promise<Map<string, unknown>> {
  const out = new Map<string, unknown>();
  if (!liveEnabled()) return out;
  const todo: string[] = [];
  for (const id of new Set(ids)) {
    const hit = schemaCache.get(id);
    if (fresh(hit)) out.set(id, hit.value);
    else todo.push(id);
  }
  await eachBatch(todo, async (batch) => {
    const found = new Map<string, unknown>();
    for (const raw of await findPages(batch, true)) {
      if (raw.endpoint_id) found.set(raw.endpoint_id, raw.openapi);
    }
    const now = Date.now();
    for (const id of batch) {
      schemaCache.set(id, { at: now, value: found.get(id) });
      out.set(id, found.get(id));
    }
  });
  return out;
}

/** Unit prices for these endpoint ids. Needs `FAL_KEY`; empty without it. */
export async function getLivePrices(
  ids: readonly string[],
): Promise<Map<string, LivePrice | null>> {
  const out = new Map<string, LivePrice | null>();
  if (!liveEnabled() || !process.env['FAL_KEY']) return out;
  const todo: string[] = [];
  for (const id of new Set(ids)) {
    const hit = priceCache.get(id);
    if (fresh(hit)) out.set(id, hit.value);
    else todo.push(id);
  }
  // Prices are advisory; leave what failed unpriced.
  await eachBatch(todo, async (batch) => {
    const body = await getJson(`${API}/models/pricing?${idQuery(batch)}`);
    const found = new Map<string, LivePrice>();
    for (const p of (body['prices'] as Array<Record<string, unknown>> | undefined) ?? []) {
      if (typeof p['endpoint_id'] === 'string' && typeof p['unit_price'] === 'number') {
        found.set(p['endpoint_id'], {
          unitPrice: p['unit_price'],
          unit: String(p['unit'] ?? 'unit'),
          currency: String(p['currency'] ?? 'USD'),
        });
      }
    }
    const now = Date.now();
    for (const id of batch) {
      const value = found.get(id) ?? null;
      priceCache.set(id, { at: now, value });
      out.set(id, value);
    }
  });
  return out;
}

export interface SearchOptions {
  query?: string;
  category?: string;
  limit?: number;
}

/** Search fal's live catalog (relevance order with a query). Throws on failure. */
export async function searchLiveModels(opts: SearchOptions): Promise<LiveModel[]> {
  if (!liveEnabled()) throw new Error('live fal catalog lookups are off (ARTIFICER_FAL_LIVE=off)');
  const params: string[] = [`limit=${Math.min(Math.max(opts.limit ?? 20, 1), 100)}`];
  if (opts.query) params.push(`q=${encodeURIComponent(opts.query)}`);
  if (opts.category) params.push(`category=${encodeURIComponent(opts.category)}`);
  const body = await getJson(`${API}/models?${params.join('&')}`);
  return ((body['models'] as RawModel[] | undefined) ?? [])
    .map(toLiveModel)
    .filter((m): m is LiveModel => m !== null);
}

/** A price as one readable line, e.g. "$0.05 per image". */
export function formatPrice(p: LivePrice): string {
  const amount = p.currency === 'USD' ? `$${p.unitPrice}` : `${p.unitPrice} ${p.currency}`;
  return `${amount} per ${p.unit}`;
}

/**
 * Why a model is unavailable, in one line: what fal says, when it retires,
 * and what it re-routes to. A model still active but scheduled to retire
 * says so, and names its replacement.
 */
export function liveNotice(m: LiveModel, now: Date = new Date()): string {
  if (m.status === 'active' && m.retiresAt && new Date(m.retiresAt) > now) {
    const day = m.retiresAt.slice(0, 10);
    const rep = m.replacement ? `; fal names ${m.replacement} as its replacement` : '';
    return `fal has scheduled this endpoint to retire on ${day}${rep}.`;
  }
  const parts = [`fal lists this endpoint as ${m.status}`];
  if (m.retiresAt) {
    const day = m.retiresAt.slice(0, 10);
    parts.push(new Date(m.retiresAt) <= now ? `retired ${day}` : `retires ${day}`);
  }
  if (m.replacement) parts.push(`requests re-route to ${m.replacement}`);
  return `${parts.join('; ')}.`;
}

/** Test-only cache reset. */
export function __resetFalLiveCacheForTests(): void {
  modelCache.clear();
  schemaCache.clear();
  priceCache.clear();
}
