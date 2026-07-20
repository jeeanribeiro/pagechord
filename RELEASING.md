# Releasing

## Versioned GitHub release

1. Bump `version` in `package.json` (the manifest version is derived from it).
2. Run the full suite locally: `pnpm lint && pnpm check && pnpm test && pnpm build && pnpm zip && pnpm e2e`.
3. Commit, tag, push:

   ```sh
   git tag -a vX.Y.Z -m "vX.Y.Z"
   git push origin main vX.Y.Z
   ```

4. The `release.yml` workflow rebuilds the extension from the tag and attaches
   the store-ready zip (`.output/bookmarklet-plus-X.Y.Z-chrome.zip`) to the
   GitHub release. Write the release notes on the GitHub release itself.

Every CI run on `main` also uploads the zip as a workflow artifact, so any
green commit is installable.

## Chrome Web Store (one-time setup, then per release)

The store listing does not exist yet. To publish:

1. Register a Chrome Web Store developer account (one-time $5 fee) at
   <https://chrome.google.com/webstore/devconsole>.
2. Create a new item and upload `.output/bookmarklet-plus-*-chrome.zip`.
3. Listing assets are ready in `docs/store/`:
   - `icon-512.png` — store icon
   - `screenshot-*.png` — 1280×800 screenshots
   - `promo-tile.png` — 440×280 small promo tile
   - `listing.md` — description copy, category, and permission justifications
   - Privacy policy: link to `PRIVACY.md` on GitHub (or host it anywhere public)
4. For subsequent releases, uploads can be automated with
   [`wxt submit`](https://wxt.dev/guide/essentials/publishing): create API
   credentials once with `npx wxt submit init`, then
   `npx wxt submit --chrome-zip .output/*-chrome.zip`.

## Regenerating assets

```sh
node scripts/gen-icon.mjs        # extension icons from the source SVG
node scripts/capture.mjs         # README + store screenshots (real UI via Playwright)
```
