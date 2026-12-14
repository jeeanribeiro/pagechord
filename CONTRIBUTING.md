# Contributing to PageChord

Use Node 24 or later and the pnpm version in package.json. Install with `pnpm install --frozen-lockfile` and run `pnpm dev` for a development browser profile.

Before opening a pull request, run `pnpm lint`, `pnpm check`, `pnpm test`, `pnpm build`, `pnpm zip` and `pnpm e2e`. Install the browser for the last step with `pnpm exec playwright install chromium`. Include screenshots for changes to the palette or manager.

## Adding an action

1. Choose a stable key and add English metadata, keywords and context requirements to `lib/catalog.json`.
2. Implement packaged behavior in `lib/page.ts`. Keep dependencies inside the injected function. Return a useful result, explain unsupported contexts and capture previous state for reversible changes.
3. Add a guide example in the corresponding position in `web/examples.txt`. Update the site generator and counts when the catalog changes.
4. Test the action with controlled fixtures, including unavailable states. Check both themes, keyboard navigation and narrow windows.

Keep site access optional and scoped. Do not introduce analytics, remotely fetched code or a dependency on a backend. See [Architecture](ARCHITECTURE.md) and [Privacy](PRIVACY.md). Never include real browsing data or private scripts in public reports.
