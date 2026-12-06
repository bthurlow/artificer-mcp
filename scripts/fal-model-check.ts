/**
 * The fal model check (`yarn fal:check`): compares artificer's catalog and
 * guides with fal's live catalog and reports
 *
 * - routes fal has deprecated, scheduled to retire, or stopped listing;
 * - newer models in a guided family that the catalog doesn't have.
 *
 * Dry run by default: prints the findings. With `--file-issues` it opens one
 * issue per finding in the "fal catalog upkeep" milestone, skipping any
 * finding that already has an issue there, open or closed (a closed issue
 * means "decided", so it is never refiled). Needs `gh` signed in.
 *
 * Exits 1 when a lookup failed (the check is incomplete), after filing what
 * it did find. The logic is in `src/catalog/model-check.ts`.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { loadCatalog } from '../src/catalog/catalog.js';
import { getLiveModels, lastLiveError, searchLiveModels } from '../src/catalog/fal-live.js';
import type { LiveModel } from '../src/catalog/fal-live.js';
import { collectFindings, issueFor, type Finding } from '../src/catalog/model-check.js';
import { registerGuideTools } from '../src/guides/index.js';
import { registeredGuides } from '../src/guides/register-guide.js';

const MILESTONE = 'fal catalog upkeep';
const fileIssues = process.argv.includes('--file-issues');
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const BACKOFF_MS = [20_000, 40_000, 60_000];

/** getLiveModels, retrying the ids a failed (e.g. rate-limited) batch left out. */
async function models(ids: readonly string[]): Promise<Map<string, LiveModel | null>> {
  const out = await getLiveModels(ids);
  for (const ms of BACKOFF_MS) {
    const missing = ids.filter((id) => !out.has(id));
    if (missing.length === 0) break;
    console.error(
      `fal lookup incomplete (${lastLiveError() ?? 'unknown'}); retrying ${missing.length} in ${ms / 1000}s`,
    );
    await wait(ms);
    for (const [id, m] of await getLiveModels(missing)) out.set(id, m);
  }
  return out;
}

/** searchLiveModels, retried with backoff; spaced so keyless runs stay under fal's limit. */
async function search(opts: { query: string; limit: number }): Promise<LiveModel[]> {
  for (let attempt = 0; ; attempt++) {
    try {
      const found = await searchLiveModels(opts);
      await wait(process.env['FAL_KEY'] ? 200 : 2_000);
      return found;
    } catch (err) {
      if (attempt >= BACKOFF_MS.length) throw err;
      console.error(
        `fal search "${opts.query}" failed (${err instanceof Error ? err.message : String(err)}); retrying in ${BACKOFF_MS[attempt] / 1000}s`,
      );
      await wait(BACKOFF_MS[attempt]);
    }
  }
}

function gh(args: string[], input?: string): string {
  return execFileSync('gh', args, { encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'inherit'] });
}

function describe(f: Finding): string {
  const issue = issueFor(f);
  const count = f.kind === 'new-model' ? ` (${f.endpoints.length} endpoint(s))` : '';
  return `[${issue.labels.join(', ')}] ${issue.title.replace(/`/g, '')}${count}`;
}

async function main(): Promise<void> {
  // Registering the guides records each one's `families`; the tools themselves aren't used.
  registerGuideTools({ tool: () => undefined } as unknown as McpServer);
  const load = await loadCatalog();
  if (!load.ok) throw new Error(load.error);

  const { findings, errors } = await collectFindings({
    catalog: load.data,
    guides: registeredGuides(),
    models,
    search,
  });

  console.log(`${findings.length} finding(s):`);
  for (const f of findings) console.log(`- ${describe(f)}`);
  for (const e of errors) console.log(`! ${e}`);

  const summary: string[] = [`## fal model check`, '', `${findings.length} finding(s).`];
  if (fileIssues) {
    const existing = JSON.parse(
      gh([
        'issue',
        'list',
        '--milestone',
        MILESTONE,
        '--state',
        'all',
        '--limit',
        '1000',
        '--json',
        'number,body',
      ]),
    ) as Array<{ number: number; body: string }>;
    let filed = 0;
    for (const f of findings) {
      const issue = issueFor(f);
      const dup = existing.find((i) => i.body.includes(issue.marker));
      if (dup) {
        console.log(`  already filed as #${dup.number}: ${describe(f)}`);
        continue;
      }
      const url = gh(
        [
          'issue',
          'create',
          '--title',
          issue.title,
          '--body-file',
          '-',
          '--milestone',
          MILESTONE,
          ...issue.labels.flatMap((l) => ['--label', l]),
        ],
        issue.body,
      ).trim();
      console.log(`  filed ${url}`);
      summary.push(`- ${url}: ${describe(f)}`);
      filed++;
    }
    console.log(`${filed} new issue(s) filed.`);
    summary.push('', `${filed} new issue(s) filed; the rest already had one.`);
  } else {
    console.log('Dry run: pass --file-issues to open issues.');
    summary.push(...findings.map((f) => `- ${describe(f)}`));
  }
  if (errors.length > 0) {
    summary.push('', '**Incomplete:**', ...errors.map((e) => `- ${e}`));
    process.exitCode = 1;
  }
  const out = process.env['GITHUB_STEP_SUMMARY'];
  if (out) appendFileSync(out, `${summary.join('\n')}\n`);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
