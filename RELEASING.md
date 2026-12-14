# Releasing PageChord

## Verify the extension

1. Check the package version and the download target in `scripts/site.mjs`. Use Node 24 and the pinned version of pnpm.
2. Run `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm check`, `pnpm test` and `pnpm exec playwright install chromium`.
3. Run `pnpm build:e2e` followed by three independent `pnpm exec playwright test --retries=0` passes. Regenerate the screenshots with `node scripts/capture.mjs`. This uses fixture data and a temporary browser profile.
4. Run `pnpm build` and `pnpm zip`. Inspect the production manifest inside `.output/pagechord-2.0.0-chrome.zip`. It should be at the root, with no required host permissions. Never distribute the e2e build.
5. Check an unpacked copy on desktop Chrome. Test a restricted page, a page with two tables, a selection, keyboard navigation, script authorization and optional permissions. Check a real video and translation with an installed language pack. Verify the actual shortcuts at `chrome://extensions/shortcuts`.

## Publish

1. Merge the verified changes into main. Push the matching annotated version tag, for example `v2.0.0`. The Release workflow builds the ZIP on Linux and attaches it to GitHub Releases. Verify the asset filename and download.
2. Generate the public pages with `node scripts/site.mjs ../site/static/pagechord` from the extension repository. Check the project link, sitemap and llms.txt in the portfolio repository. Build and publish the site. Check the home page, privacy policy, action guides and download.
3. Open the [Chrome Web Store dashboard](https://chrome.google.com/webstore/devconsole). Update an existing listing if one exists to preserve its extension ID. Otherwise create the first listing. Upload the release ZIP. Use the [listing and reviewer notes](docs/store/listing.md) and promotional assets in that folder.
4. Check permission justifications, disclosure answers and contact address against the final package. Select public distribution, verify automatic publishing after approval, then submit for review. Record the item ID and submission status.
5. Once the listing is live, add its verified URL to the README and website. Keep GitHub installation instructions available for developers.
