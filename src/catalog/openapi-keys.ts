/**
 * Accepted input keys for a fal model, read from its OpenAPI 3.0 document
 * (fetched live by `getModelSchema`). Moved here from the old
 * `scripts/build-fal-input-keys.mjs`, which distilled the committed spec
 * snapshots into `fal-input-keys.json`.
 */

/** Accepted input keys for one fal model. */
export interface FalInputKeys {
  /** Top-level property names on the model's input schema. */
  top: string[];
  /** Dotted paths of nested object properties, e.g. `audio_setting.format`. */
  nested: string[];
}

type Json = Record<string, unknown>;

/** How deep to walk `$ref`s when collecting nested property paths. */
const MAX_DEPTH = 2;

const asObj = (v: unknown): Json | undefined =>
  v !== null && typeof v === 'object' ? (v as Json) : undefined;

/** Resolve a local `#/components/schemas/X` ref against the document. */
function deref(doc: unknown, ref: unknown): Json | undefined {
  if (typeof ref !== 'string' || !ref.startsWith('#/')) return undefined;
  let node: unknown = doc;
  for (const part of ref.slice(2).split('/')) {
    node = asObj(node)?.[part];
    if (node === undefined) return undefined;
  }
  return asObj(node);
}

/**
 * The request-input schema: the POST operation's `requestBody` `$ref`.
 * Anchored on the operation rather than a schema name, because fal's names
 * vary per model (`LynxInput`, `SoundEffectsGeneratorInput`, …).
 */
export function findInputSchema(doc: unknown): Json | undefined {
  for (const ops of Object.values(asObj(asObj(doc)?.['paths']) ?? {})) {
    for (const [verb, op] of Object.entries(asObj(ops) ?? {})) {
      if (verb.toLowerCase() !== 'post') continue;
      const content = asObj(asObj(asObj(op)?.['requestBody'])?.['content']);
      const ref = asObj(asObj(content?.['application/json'])?.['schema'])?.['$ref'];
      const schema = deref(doc, ref);
      if (asObj(schema?.['properties'])) return schema;
    }
  }
  return undefined;
}

/**
 * Top-level property names in fal's declared order
 * (`x-fal-order-properties`), stable across fal's reshuffles of
 * `properties`. Falls back to sorted keys, and never drops a property the
 * order array omits.
 */
export function orderedTopKeys(schema: Json): string[] {
  const props = Object.keys(asObj(schema['properties']) ?? {});
  const declared = schema['x-fal-order-properties'];
  if (!Array.isArray(declared)) return [...props].sort();
  const known = new Set(props);
  const ordered = declared.filter((k): k is string => typeof k === 'string' && known.has(k));
  const seen = new Set(ordered);
  return [...ordered, ...props.filter((k) => !seen.has(k)).sort()];
}

/**
 * The accepted top-level keys and the dotted paths of nested object
 * properties. Nested paths make a warning actionable: knowing
 * `audio_format` is wrong is half an answer; knowing `audio_setting.format`
 * exists is the whole one.
 */
export function collectKeys(doc: unknown): FalInputKeys | null {
  const schema = findInputSchema(doc);
  if (!schema) return null;
  const top = orderedTopKeys(schema);
  const nested: string[] = [];
  const walk = (props: Json | undefined, prefix: string, depth: number): void => {
    if (depth > MAX_DEPTH) return;
    for (const [name, prop] of Object.entries(props ?? {})) {
      const p = asObj(prop);
      const items = asObj(p?.['items']);
      // Unwrap a $ref, and arrays to their item schema.
      const target = p?.['$ref']
        ? deref(doc, p['$ref'])
        : items?.['$ref']
          ? deref(doc, items['$ref'])
          : p;
      const childProps = asObj(target?.['properties']);
      if (childProps) {
        for (const child of Object.keys(childProps)) nested.push(`${prefix}${name}.${child}`);
        walk(childProps, `${prefix}${name}.`, depth + 1);
      }
    }
  };
  walk(asObj(schema['properties']), '', 1);
  return { top, nested: [...new Set(nested)].sort() };
}

export interface InputParam {
  name: string;
  type?: string;
  required: boolean;
  default?: unknown;
  enum?: unknown[];
  minimum?: number;
  maximum?: number;
  description?: string;
}

/** Describe a property's type, following one `$ref` / `anyOf` level. */
function typeOf(doc: unknown, p: Json): Pick<InputParam, 'type' | 'enum'> {
  const target = p['$ref'] ? (deref(doc, p['$ref']) ?? p) : p;
  if (Array.isArray(target['enum']))
    return { type: String(target['type'] ?? 'enum'), enum: target['enum'] };
  if (Array.isArray(target['anyOf'])) {
    const types = (target['anyOf'] as unknown[])
      .map((a) => asObj(a))
      .map((a) => (a?.['$ref'] ? String(a['$ref']).split('/').pop() : a?.['type']))
      .filter((t): t is string => typeof t === 'string');
    return { type: types.join(' | ') || undefined };
  }
  if (target['type'] === 'array') {
    const items = asObj(target['items']);
    const item = items?.['$ref'] ? String(items['$ref']).split('/').pop() : items?.['type'];
    return { type: `array<${typeof item === 'string' ? item : 'unknown'}>` };
  }
  if (typeof target['type'] === 'string') return { type: target['type'] };
  return { type: target['$ref'] ? String(p['$ref']).split('/').pop() : undefined };
}

/** One entry per top-level input, in fal's order, for `fal_model_info`. */
export function describeInputs(doc: unknown): InputParam[] | null {
  const schema = findInputSchema(doc);
  if (!schema) return null;
  const props = asObj(schema['properties']) ?? {};
  const required = new Set(
    Array.isArray(schema['required']) ? (schema['required'] as string[]) : [],
  );
  return orderedTopKeys(schema).map((name) => {
    const p = asObj(props[name]) ?? {};
    const desc = typeof p['description'] === 'string' ? p['description'].split('\n')[0] : undefined;
    return {
      name,
      ...typeOf(doc, p),
      required: required.has(name),
      ...(p['default'] !== undefined ? { default: p['default'] } : {}),
      ...(typeof p['minimum'] === 'number' ? { minimum: p['minimum'] } : {}),
      ...(typeof p['maximum'] === 'number' ? { maximum: p['maximum'] } : {}),
      ...(desc ? { description: desc.length > 200 ? `${desc.slice(0, 197)}…` : desc } : {}),
    };
  });
}
