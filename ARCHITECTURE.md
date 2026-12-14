# PageChord architecture

PageChord uses Manifest V3, WXT, Svelte 5, TypeScript and Tailwind. It bundles its own code, fonts and icons. The public website never sends commands to installed extensions.

## Entry points

- The popup in `entrypoints/popup` owns search, keyboard navigation, action parameters, results and downloads. The overlay loads the same UI in an extension iframe, inside a closed shadow root. The background gives it a one-time session token scoped to the originating tab.
- The manager in `entrypoints/manager` edits a working copy. Local draft keys are separate from saved versions. Each editor instance belongs to a script ID. CodeMirror transactions persist across keystrokes and a theme compartment updates independently.
- The service worker in `entrypoints/background.ts` handles commands, context menus, on-install migration, checked requests and optional site rules. A test run never selects a different tab as a fallback.

## Action execution

`lib/catalog.json` defines the 42 stable keys and their search metadata. Both the packaged library and the public action guides use this catalog. In `lib/actions.ts`, context inspection gathers counts and flags in the top frame. Ranking combines contextual availability, text matching, user pins and local history. The worker verifies the current URL and injects into the specific document ID captured during connection.

| Kind    | Implementation                                                                                                                           |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| builtin | A stable key dispatches to packaged code in `lib/page.ts` through Chrome scripting.                                                      |
| visual  | An operation, selector, optional domain and value invoke a fixed set of handlers in the same isolated world.                             |
| script  | `lib/exec.ts` uses Acorn to locate a final expression, wraps the user's code for async results and logs and invokes Chrome user scripts. |

User scripts require the Chrome toggle. A missing API returns instructions. There is no eval fallback. Scripts in the main world can interact with page code. The isolated choice maps to the user script world. A timeout reports uncertainty because the browser can keep the task running. Packaged toggles retain undo callbacks for the current top document. Reloading ends that state.

## Persistence

Chrome sync stores small records under `script:<id>`, settings, favorites and rules. Local storage holds overflow source under `code:<id>`, device-only records, drafts, history, usage and product comparisons. A record with a missing body is explicitly unavailable. The manager prevents saving an incomplete backup.

The v1 migration takes a local snapshot before setting schema 2. The packaged catalog is available immediately and needs no asynchronous seeding. JSON import validates the version and identifiers, shows source for review and requires an explicit conflict decision to replace a saved action. Replaced actions enter version history. Imported site rules start disabled.

## Permissions

Manual execution uses temporary access to the current site. Only a bookmark scan requests bookmarks. Site rules request a matching origin and check the grant before automatic execution. See [the listing](docs/store/listing.md) for the full permission rationale. Only the e2e build grants the fixture origins during installation.

## Testing and publishing

Vitest exercises parsing, conversion, storage, search, migration and permissions. Playwright runs the unpacked extension in a fresh Chromium profile against local fixtures. The website generator in `scripts/site.mjs` creates the home page, privacy page, action pages and self-hosted assets. CI uses a production build for the public ZIP. See [Releasing](RELEASING.md).
