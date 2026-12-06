import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { registerTool } from '../utils/register.js';
import { type GuideLiveOptions, currentModelsSection } from './live-section.js';

const registered = new Map<string, GuideLiveOptions>();

/** Every registered prompt guide and its live options (for the model check). */
export function registeredGuides(): ReadonlyMap<string, GuideLiveOptions> {
  return registered;
}

/**
 * Register a prompt guide: its durable prose, followed at call time by the
 * live "Current models" section for the catalog routes that name it. A
 * failed live lookup never fails the guide; the prose still comes back.
 */
export function registerPromptGuide(
  server: McpServer,
  name: string,
  description: string,
  text: string,
  live: GuideLiveOptions = {},
): void {
  registered.set(name, live);
  registerTool<Record<string, never>>(server, name, description, z.object({}).shape, async () => {
    let section: string;
    try {
      section = await currentModelsSection(name, live);
    } catch (err) {
      section = `## Current models (live from fal)\n\nCouldn't build this section (${err instanceof Error ? err.message : String(err)}). \`model_catalog\` lists the routes.`;
    }
    return {
      content: [{ type: 'text', text: section ? `${text.trimEnd()}\n\n${section}\n` : text }],
    };
  });
}
