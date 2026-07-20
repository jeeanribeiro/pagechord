# Bookmarklet Plus

**Give bookmarklets superpowers: organize, edit, sync, and run them anywhere — even on CSP-locked pages.**

[![CI](https://github.com/jeeanribeiro/bookmarklet-plus/actions/workflows/ci.yml/badge.svg)](https://github.com/jeeanribeiro/bookmarklet-plus/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Chrome MV3](https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?logo=googlechrome&logoColor=white)](https://developer.chrome.com/docs/extensions/develop/migrate)

![The Bookmarklet Plus command palette](docs/assets/hero.png)

Bookmarklets are the smallest, most personal automation tool a browser ever
shipped — and Chrome left them behind. There is no editor, no search, and on any
security-conscious site the Content-Security-Policy silently swallows the click:
a bookmarklet is just a `javascript:` URL, and any page whose CSP omits
`'unsafe-inline'` ignores it. GitHub, Google, your bank — nothing happens.

Bookmarklet Plus is a Manifest V3 extension that fixes the whole workflow.
Scripts are injected through the `userScripts` / `scripting` extension APIs
instead of `javascript:` URLs, so they run on pages where classic bookmarklets
have been dead for years.

## Features

- **Command palette** — click the toolbar icon, fuzzy-search, hit <kbd>Enter</kbd>.
  Pinned favorites on top, ranked by usage, fully keyboard-driven
  (<kbd>↑</kbd><kbd>↓</kbd> navigate, <kbd>Enter</kbd> run, <kbd>Ctrl+Enter</kbd> edit, <kbd>Esc</kbd> close).
- **Runs where bookmarklets can't** — the CSP-aware engine tries
  `chrome.userScripts.execute()` (exempt from page CSP, Chrome 135+) and falls
  back to `chrome.scripting.executeScript()`. When a strict CSP blocks the
  fallback, you get an honest hint instead of silence.
- **A real editor** — CodeMirror 6 with JavaScript highlighting, Prettier
  format-on-save, per-script icon, tags, and notes — plus a **test-run button
  that captures the page's console output** right under the editor.
- **One-click import** — scan your bookmarks bar and import every `javascript:`
  bookmark you already own. JSON export/import for backup and sharing.
- **Sync built in** — scripts live in `chrome.storage.sync` and follow your
  profile; oversized scripts overflow to local storage automatically.
- **Power features** — bind scripts to keyboard slots (<kbd>Alt+Shift+1…4</kbd>),
  run from the right-click menu, opt-in auto-run rules per host.
- **Starter gallery** — ships with ten genuinely useful scripts (outline all
  links, zap sticky elements, copy page as Markdown link, color picker, reading
  time, table → CSV, Wayback Machine, …) so it earns its place in 30 seconds.
- **Private by design** — no servers, no analytics, no remote code, zero
  network requests. See [PRIVACY.md](PRIVACY.md).

## The manager

Every script gets a full-page editor with metadata, an execution-world switch,
and a test-run console that shows exactly what happened on the target tab:

![The manager: CodeMirror 6 editor with a captured test run](docs/assets/manager.png)

## Install

The Chrome Web Store listing is not up yet — installing from source takes about
a minute:

```sh
git clone https://github.com/jeeanribeiro/bookmarklet-plus.git
cd bookmarklet-plus
pnpm install
pnpm build
```

Then open `chrome://extensions`, enable **Developer mode**, click **Load
unpacked**, and pick the `.output/chrome-mv3` folder. (Alternatively, grab
`bookmarklet-plus-*-chrome.zip` from the
[latest release](https://github.com/jeeanribeiro/bookmarklet-plus/releases) and
load the unzipped folder the same way.)

**Recommended:** on the `chrome://extensions` card for Bookmarklet Plus, turn on
**Allow User Scripts** (Chrome 138+). That enables the CSP-proof execution path
so scripts run even on strict-CSP pages. Without it everything still works
through the scripting API, which locked-down pages can block.

## Usage

1. Click the toolbar icon (pin it!) — the palette opens with the starter
   gallery already loaded.
2. Type a few letters, press <kbd>Enter</kbd> — the script runs on the current tab.
3. Click **Manage** for the full editor: write new scripts, tag them, pin
   favorites, bind keyboard slots, set up auto-run rules.
4. Already have bookmarklets? **Import from bookmarks bar** pulls them all in
   with one click.

### Execution worlds

Each script picks where it runs:

- **MAIN** (default) — sees the page's own JavaScript globals, exactly like a
  classic bookmarklet.
- **ISOLATED** — a private sandbox next to the page: same DOM, separate
  globals, immune to the page's monkey-patching.

## Architecture

```mermaid
flowchart LR
    subgraph UI
        P[Popup<br/>command palette] --- M[Manager<br/>CodeMirror 6 editor]
    end
    B[Background<br/>service worker]
    P -- "run-script" --> B
    M -- "run-code + capture" --> B
    B --> E{exec engine}
    E -- "1. userScripts.execute<br/>CSP-exempt" --> T[(target tab)]
    E -- "2. scripting.executeScript<br/>indirect eval" --> T
    B <--> S[(storage.sync<br/>+ local overflow)]
```

The interesting parts, in depth — MV3 constraints, the CSP execution matrix,
the permission philosophy, and the sync-overflow storage layout — are in
[ARCHITECTURE.md](ARCHITECTURE.md).

| Page CSP                          | `javascript:` URL | scripting + eval | userScripts.execute |
| --------------------------------- | ----------------- | ---------------- | ------------------- |
| none                              | ✓                 | ✓                | ✓                   |
| `script-src 'self' 'unsafe-eval'` | ✗                 | ✓                | ✓                   |
| `script-src 'self'` (strict)      | ✗                 | ✗ (hint shown)   | ✓                   |

The Playwright e2e suite serves pages with exactly these CSP profiles and
asserts every cell of that table against the packed extension.

## Development

```sh
pnpm install
pnpm dev        # live-reloading extension in a scratch Chrome profile (WXT)
pnpm lint       # ESLint + Prettier
pnpm check      # svelte-check, strict TypeScript
pnpm test       # Vitest: storage layout, codec, fuzzy, rules, import, gallery
pnpm e2e        # Playwright: the packed extension against a CSP matrix
pnpm build      # production build in .output/chrome-mv3
pnpm zip        # store-ready zip
```

Built with [WXT](https://wxt.dev), Svelte 5, Tailwind 4, and strict TypeScript.
Screenshots in this README are captured from the real extension by
`scripts/capture.mjs`.

## Roadmap

- Chrome Web Store listing (assets are ready in `docs/store/`)
- Firefox support (`scripting` is portable; `userScripts` differs per browser)
- Script sharing via URL
- Per-site palette suggestions (rank scripts by the host you're on)

## Contributing

Issues and PRs welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE) © Jean Ribeiro
