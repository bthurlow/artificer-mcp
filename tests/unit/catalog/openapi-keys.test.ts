import { describe, it, expect } from 'vitest';
import {
  collectKeys,
  describeInputs,
  findInputSchema,
  orderedTopKeys,
} from '../../../src/catalog/openapi-keys.js';

// A minimal fal-shaped OpenAPI doc: the input schema is reachable only via
// the POST requestBody $ref, which is what findInputSchema anchors on
// (fal's schema NAMES vary per model, so a name heuristic would miss some).
function doc(schema: Record<string, unknown>): Record<string, unknown> {
  return {
    paths: {
      '/m': {
        post: {
          requestBody: {
            content: { 'application/json': { schema: { $ref: '#/components/schemas/In' } } },
          },
        },
      },
    },
    components: { schemas: { In: schema } },
  };
}

describe('findInputSchema', () => {
  it('resolves the POST requestBody $ref', () => {
    const d = doc({ properties: { prompt: {} } });
    expect(findInputSchema(d)).toEqual({ properties: { prompt: {} } });
  });

  it('returns undefined when there is no POST body schema', () => {
    expect(findInputSchema({ paths: { '/m': { get: {} } } })).toBeUndefined();
  });
});

describe('collectKeys', () => {
  it('collects top keys in declared order and nested paths sorted', () => {
    const d = doc({
      'x-fal-order-properties': ['prompt', 'audio_setting'],
      properties: {
        audio_setting: { $ref: '#/components/schemas/AS' },
        prompt: { type: 'string' },
      },
    });
    (d.components as { schemas: Record<string, unknown> }).schemas.AS = {
      properties: { sample_rate: {}, format: {}, bitrate: {} },
    };
    expect(collectKeys(d)).toEqual({
      top: ['prompt', 'audio_setting'],
      nested: ['audio_setting.bitrate', 'audio_setting.format', 'audio_setting.sample_rate'],
    });
  });

  it('returns null when the doc has no input schema', () => {
    expect(collectKeys({ paths: {} })).toBeNull();
  });
});

describe('orderedTopKeys', () => {
  // fal reshuffles `properties` freely — 235 of 262 models on 2026-08-17
  // with no semantic change — but publishes a stable canonical order as
  // `x-fal-order-properties`. Reading Object.keys instead churned 1233
  // lines of the derived map and buried the drift PR's only reviewable
  // file in noise.
  const ORDER = ['prompt', 'audio_url', 'resolution', 'seed'];

  it('follows fal declared order, not JSON insertion order', () => {
    const schema = {
      'x-fal-order-properties': ORDER,
      properties: { seed: {}, prompt: {}, resolution: {}, audio_url: {} },
    };
    expect(orderedTopKeys(schema)).toEqual(ORDER);
  });

  it('produces the same result when upstream reshuffles properties', () => {
    const a = {
      'x-fal-order-properties': ORDER,
      properties: { prompt: {}, audio_url: {}, resolution: {}, seed: {} },
    };
    const b = {
      'x-fal-order-properties': ORDER,
      properties: { seed: {}, resolution: {}, audio_url: {}, prompt: {} },
    };
    expect(orderedTopKeys(a)).toEqual(orderedTopKeys(b));
  });

  it('falls back to sorted keys when the extension is absent', () => {
    const schema = { properties: { seed: {}, prompt: {}, audio_url: {} } };
    expect(orderedTopKeys(schema)).toEqual(['audio_url', 'prompt', 'seed']);
  });

  it('never drops a property the order array omits', () => {
    // A partial extension must not silently shrink the accepted key set —
    // that would make the extra_params check reject a valid key.
    const schema = {
      'x-fal-order-properties': ['prompt'],
      properties: { prompt: {}, zeta: {}, alpha: {} },
    };
    expect(orderedTopKeys(schema)).toEqual(['prompt', 'alpha', 'zeta']);
  });

  it('ignores order entries for properties that do not exist', () => {
    const schema = {
      'x-fal-order-properties': ['prompt', 'ghost'],
      properties: { prompt: {} },
    };
    expect(orderedTopKeys(schema)).toEqual(['prompt']);
  });
});

describe('describeInputs', () => {
  it('lists inputs in fal order with type, required, default, enum and range', () => {
    const d = doc({
      'x-fal-order-properties': ['prompt', 'duration', 'resolution', 'image_urls', 'end_image_url'],
      required: ['prompt'],
      properties: {
        resolution: { type: 'string', enum: ['720p', '1080p'], default: '1080p' },
        duration: {
          type: 'integer',
          minimum: 3,
          maximum: 30,
          default: 5,
          description: 'Seconds.\nMore detail.',
        },
        prompt: { type: 'string', description: 'What to make.' },
        image_urls: { type: 'array', items: { type: 'string' } },
        end_image_url: { anyOf: [{ type: 'string' }, { type: 'null' }] },
      },
    });
    expect(describeInputs(d)).toEqual([
      { name: 'prompt', type: 'string', required: true, description: 'What to make.' },
      {
        name: 'duration',
        type: 'integer',
        required: false,
        default: 5,
        minimum: 3,
        maximum: 30,
        description: 'Seconds.',
      },
      {
        name: 'resolution',
        type: 'string',
        enum: ['720p', '1080p'],
        required: false,
        default: '1080p',
      },
      { name: 'image_urls', type: 'array<string>', required: false },
      { name: 'end_image_url', type: 'string | null', required: false },
    ]);
  });

  it('returns null without an input schema', () => {
    expect(describeInputs({ paths: {} })).toBeNull();
  });
});
