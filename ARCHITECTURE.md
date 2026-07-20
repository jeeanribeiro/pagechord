# Architecture

Bookmarklet Plus is a Manifest V3 Chrome extension built with
[WXT](https://wxt.dev) + Svelte 5 + Tailwind 4 + strict TypeScript.

```
entrypoints/
  background.ts     service worker: run routing, slots, menus, auto-run
  popup/            command palette (action popup)
  manager/          full-page editor (options_ui, opens in a tab)
lib/
  storage.ts        sync-first storage with local overflow
  exec.ts           the CSP-aware execution engine
  bookmarklet.ts    javascript: URL codec
  fuzzy.ts          palette fuzzy matcher
  rules.ts          auto-run host matching
  importer.ts       bookmarks-bar import + JSON bundles
  gallery.ts        starter gallery
```

## Why classic bookmarklets broke

A bookmarklet is a `javascript:` URL. Clicking one is treated as **inline
script**, so any page whose `Content-Security-Policy` sets `script-src`
without `'unsafe-inline'` — which today includes GitHub, Google properties,
most banks, and virtually every security-conscious site — silently ignores
the click. On top of that, Chrome's bookmark manager offers no editor, no
search that understands code, and no organization beyond folders.

## The execution model

Manifest V3 forbids remote code but explicitly allows _user_ scripts through
two APIs. `lib/exec.ts` tries them in order of robustness:

```
runScript(code, world)
  │
  ├─ 1. chrome.userScripts.execute()          Chrome 135+, user-enabled
  │      injects the raw source string
  │      world: MAIN or USER_SCRIPT
  │      ✓ exempt from the page CSP entirely
  │
  └─ 2. chrome.scripting.executeScript()      always available
         injects a serialized runner function
         that calls indirect eval(code)
         world: MAIN or ISOLATED
         ✗ page CSP can block eval in MAIN world
           → detected and surfaced with a fix-it hint
```

| Page CSP                          | `javascript:` URL | scripting + eval | userScripts.execute |
| --------------------------------- | ----------------- | ---------------- | ------------------- |
| none                              | ✓                 | ✓                | ✓                   |
| `script-src 'self' 'unsafe-eval'` | ✗                 | ✓                | ✓                   |
| `script-src 'self'` (strict)      | ✗                 | ✗ (hint shown)   | ✓                   |

The Playwright e2e suite serves test pages with exactly these three CSP
profiles and asserts the table above.

### Worlds

Each script chooses its execution world:

- **MAIN** (default) — sees the page's own JavaScript globals, exactly like a
  classic bookmarklet. Required for scripts that poke at the page's SPA state.
- **ISOLATED / USER_SCRIPT** — a private sandbox next to the page. Same DOM,
  separate globals. Useful when the page monkey-patches prototypes or when a
  script should not collide with page code.

### Why the userScripts toggle?

`chrome.userScripts` only becomes available after the user flips **Allow User
Scripts** for the extension (`chrome://extensions`, Chrome 138+; Developer
Mode on older versions). That is a deliberate Chrome policy decision — an
extension executing arbitrary strings is a user-script manager by definition.
Bookmarklet Plus works without it (path 2), and the settings page shows
exactly which engine is active.

## Permission philosophy

The default install is **activeTab + scripting + storage + contextMenus
(+ userScripts, dormant until the toggle)**. The extension can only touch a
page when you invoke it on that page.

Everything broader is opt-in at the moment of use:

- `bookmarks` — requested when you click "Import from bookmarks bar".
- Per-host access — requested when you create an auto-run rule for a host.
- All-sites access — an explicit button in settings, needed only for running
  on background tabs and auto-run everywhere.

## Storage layout

`chrome.storage.sync` gives 100 KB total / 8 KB per item, synced across the
user's devices. Bookmarklets are usually tiny, but not always, so
`lib/storage.ts` picks a layout per script:

1. record + code inline in sync (fits in one item),
2. record in sync, body overflowed to `chrome.storage.local` behind a
   pointer (`codeInLocal`),
3. whole record in local when the sync total quota is exhausted.

Reads merge both areas; the newer `updatedAt` wins. The unit tests enforce
this against a fake `chrome.storage` that implements the real quota numbers.

## Testing strategy

- **Vitest** covers the pure core: storage layout decisions, URL codec,
  fuzzy ranking, host-rule matching, import dedupe, bundle validation, and
  gallery integrity (every entry must parse via `new Function`).
- **Playwright** drives the real packed extension in Chromium
  (`launchPersistentContext` + `--load-extension`): gallery seeding, palette
  search-and-run with DOM assertions on the target page, the CSP matrix
  above, manager editing, and the capture-console test run. The e2e build
  grants host access to `localhost` only (see `wxt.config.ts`) because
  granting `activeTab` requires a real user gesture on browser UI, which
  automation cannot produce; the store build keeps the minimal footprint.
