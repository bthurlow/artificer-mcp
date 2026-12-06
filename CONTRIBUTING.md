# Contributing to artificer-mcp

Thanks for looking at the code. Quick notes below for the bits that aren't obvious from reading the source.

## Development

```bash
yarn install
yarn dev      # stdio MCP server against src/
yarn ci       # lint + format + typecheck + build + unit tests (runs in CI)
```

The repo uses Yarn 4 (`node-modules` linker), and the release is committed at `.yarn/releases/`. Any globally installed `yarn` (Classic 1.22+, Volta, or corepack) reads `yarnPath` from `.yarnrc.yml` and hands off to that pinned version, so there is nothing to install. To upgrade, run `yarn set version <x.y.z>` and commit the result.

### Dependency security alerts

When scanning Dependabot alerts or updates, **only act on direct dependencies**, meaning the packages listed in `package.json`. Those are the versions we control.

- **Direct alert:** bump that dependency.
- **Transitive alert:** leave it to the upstream package that depends on it. Don't pin it with `resolutions`, don't refresh the lockfile just to pull in a newer transitive version, and don't dismiss the alert. It stays open until the upstream package ships a fix and we pick that up in a normal direct-dependency bump.

## Generation tool providers

Artificer wraps multiple generative-media providers behind MCP tools. Each provider has its own SDK pin and bake-off expectations.

### Google (`@google/genai`)

Default range-pinned (`^`). Bumping within the semver range is fine without special testing beyond `yarn ci`.

### fal.ai (`@fal-ai/client`)

**Pinned to an exact version.** See `package.json`.

Upgrading `@fal-ai/client` is not a routine dependency bump. The SDK is on the critical path for the talking-head video pipeline, and SDK-level changes (queue polling semantics, storage upload shape, error body parsing) can regress the transport in ways the unit tests don't catch. Before merging an upgrade:

1. Read the upstream changelog. Flag any queue, storage, or error-handling changes.
2. Re-run the talking-head bake-off against the current default model (Wan 2.7). The script is `scripts/fal-bakeoff.mjs`; expected spend is ~$2–3.
3. Update `docs/plans/fal-bakeoff-2026-04-23.md` with the new SDK version and re-confirm the Wan / Kling / veed rubric scores.
4. Spot-check the models the bake-off uses with `fal_model_info`: input schemas come live from fal, so there is nothing to re-sync.

### fal's live catalog

artificer reads fal's model data live, through fal's Platform APIs (`src/catalog/fal-live.ts`): status, retirement date and replacement from `GET https://api.fal.ai/v1/models`, input schemas from the same endpoint with `expand=openapi-3.0`, and prices from `/v1/models/pricing` (needs `FAL_KEY`). Lookups are cached for an hour and fall back silently to `models.json` when fal can't be reached. `ARTIFICER_FAL_LIVE=off` turns them off; the unit tests set it, so they never touch the network.

So there are no spec snapshots to sync. `models.json` holds only what fal doesn't publish: our slugs, capability and sub-class, prompt guide, and the `cost` description last copied from fal's model page. The catalog rule: a fal route is removed as soon as fal marks it deprecated or retired, or gives it a retirement date (see UPGRADING 0.16.0).

### The fal model check

`yarn fal:check` compares the catalog and guides with fal's live catalog (a dry run: it only prints). It finds:

- **routes to drop** (label `guide-update`): any catalog route fal has deprecated, scheduled to retire, or stopped listing;
- **new models** (label `new-model`): a model release in a guided family (each guide's `families`), published after the guide's newest model, that the catalog doesn't have. A release's variants (t2v, i2v, reference…) are one finding.

The **fal Model Check** workflow (weekly on Mondays, or Actions → Run workflow) runs it with `--file-issues`: one issue per finding in the **fal catalog upkeep** milestone, filed by `bthurlow-release-bot`. A finding that already has an issue there, open or closed, is skipped, so close a `new-model` issue as "not planned" to decline the model for good. A manual run's `dry_run` input lists the findings in the run summary without filing. Working the milestone means: drop or swap the routes the `guide-update` issues name, and for each `new-model` issue, decide, then add the model to `models.json` and its guide (inputs and price from `fal_model_info`).

The check runs without `FAL_KEY` (fal's keyless rate limit makes it take a few minutes); add a `FAL_KEY` repository secret to make it faster.

## Tests

- `yarn test:unit` — fast, no external calls. Runs on every `yarn ci`.
- `yarn test:integration` — requires `INTEGRATION=1` plus the provider API keys (`GOOGLE_API_KEY`, `FAL_KEY`) set in the environment. Exercises live APIs and costs real money; gate on intentional triggers.

Tests live under `tests/unit/{domain}/` and `tests/integration/`.
