# Contributing

Thanks for taking an interest in Bookmarklet Plus!

## Getting set up

```sh
pnpm install
pnpm dev          # launches Chrome with the extension in dev mode (WXT)
```

## Before you open a PR

Run the full local check suite — CI runs exactly the same commands:

```sh
pnpm lint         # ESLint + Prettier
pnpm check        # svelte-check (strict TypeScript)
pnpm test         # Vitest unit tests
pnpm build        # production build
pnpm e2e          # Playwright extension e2e (needs Chromium: npx playwright install chromium)
```

## Guidelines

- Keep the default permission footprint minimal. Anything that needs more than
  `activeTab + scripting + storage` must be an optional permission requested at the moment the
  user opts in.
- No remote code, no analytics, no network requests. This is a hard rule (see PRIVACY.md).
- New pure logic (parsing, matching, storage layout) belongs in `lib/` with unit tests.
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org)
  (`feat:`, `fix:`, `docs:`, …).

## Adding a starter-gallery script

Gallery entries live in `lib/gallery.ts`. A good entry is:

- genuinely useful to a broad audience,
- self-contained (no remote code, no libraries),
- idempotent or toggleable where possible,
- covered by the existing gallery tests (`pnpm test`).
