# Privacy Policy — Bookmarklet Plus

_Last updated: 2026-07-19_

Bookmarklet Plus is built on a simple rule: **your data never leaves your browser.**

## What the extension stores

- Your bookmarklets (name, icon, tags, notes, source code) and settings are stored in
  `chrome.storage.sync` and `chrome.storage.local`. Sync storage is replicated between your own
  devices by Chrome's built-in profile sync — the extension itself has no server and never
  transmits anything.
- Run counters and timestamps are stored alongside each script, locally, so the palette can rank
  your most-used scripts.

## What the extension does NOT do

- **No analytics, no telemetry, no tracking.** There is no measurement code of any kind.
- **No remote code.** The extension never downloads or executes code from the network. The only
  scripts that run are the ones you wrote, imported from your own bookmarks, or seeded from the
  built-in starter gallery that ships inside the extension package.
- **No network requests.** The extension makes zero requests to any server.
- **No selling or sharing of data.** There is nothing to sell or share.

## Permissions, explained

| Permission             | Why it is needed                                                                                          |
| ---------------------- | --------------------------------------------------------------------------------------------------------- |
| `activeTab`            | Run a bookmarklet on the tab you invoked it on (toolbar click, shortcut, or context menu).                |
| `scripting`            | Inject your script into that tab.                                                                         |
| `storage`              | Store your scripts and settings.                                                                          |
| `contextMenus`         | The "Run bookmarklet" right-click menu.                                                                   |
| `userScripts`          | The CSP-proof execution path. Only active after you enable "Allow User Scripts" in `chrome://extensions`. |
| `bookmarks` (optional) | Requested only when you click "Import from bookmarks bar", to scan for `javascript:` bookmarks.           |
| Host access (optional) | Off by default. Requested per host when you create an auto-run rule, or globally if you opt in.           |

## Your scripts are yours

Everything can be exported to a plain JSON file at any time from the manager, and the extension
works entirely offline.

## Contact

Questions? Open an issue at <https://github.com/jeeanribeiro/bookmarklet-plus/issues>.
