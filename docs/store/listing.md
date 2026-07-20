# Chrome Web Store listing

Everything needed to fill in the store listing form. Assets live next to this file.

## Basics

- **Name:** Bookmarklet Plus
- **Category:** Workflow & Planning (alt: Developer Tools)
- **Summary (132 chars max):**
  Give bookmarklets superpowers: organize, edit, sync, and run them anywhere — even on CSP-locked pages.

## Description

Bookmarklets are the smallest, most personal automation tool ever shipped in a
browser — and Chrome has left them behind. There is no editor, no search, and on
any security-conscious site the Content-Security-Policy silently swallows the
click.

Bookmarklet Plus fixes all of it:

⚡ COMMAND PALETTE — Press the toolbar button (or a shortcut), fuzzy-search your
scripts, hit Enter. Pinned favorites stay on top; everything is keyboard-first.

🛡 RUNS WHERE BOOKMARKLETS CAN'T — Scripts are injected through the extension
APIs (userScripts / scripting), not a javascript: URL, so they work on pages
whose CSP blocks classic bookmarklets. Flip "Allow User Scripts" once and even
strict-CSP pages (GitHub, banks) run fine.

✏️ A REAL EDITOR — CodeMirror 6 with JavaScript highlighting, Prettier
format-on-save, per-script name, icon, tags and notes, plus a test-run button
that captures the page's console output right in the editor.

📥 ONE-CLICK IMPORT — Scan the bookmarks bar and import every javascript:
bookmark you already have, in one click. JSON export/import for backup and
sharing.

🔁 SYNC — Scripts live in Chrome sync storage (with automatic local overflow
for big ones), so they follow your profile.

⌨️ POWER FEATURES — Bind scripts to keyboard shortcuts, run from the right-click
menu, and opt-in auto-run rules per host.

🎁 STARTER GALLERY — Ships with ten genuinely useful scripts: outline all
links, zap sticky elements, copy page as Markdown link, color picker, reading
time, table to CSV, Wayback Machine, and more.

🔒 PRIVATE BY DESIGN — Everything stays in your browser. No servers, no
analytics, no remote code, zero network requests.

Open source: https://github.com/jeeanribeiro/bookmarklet-plus

## Privacy

- **Privacy policy URL:** https://github.com/jeeanribeiro/bookmarklet-plus/blob/main/PRIVACY.md
- Single purpose: manage and run user-authored bookmarklets.
- No remote code: all executed code is authored or imported by the user and
  stored locally; the extension package contains everything else.

## Permission justifications

| Permission                  | Justification                                                                                  |
| --------------------------- | ---------------------------------------------------------------------------------------------- |
| `activeTab`                 | Run the chosen bookmarklet on the tab the user invoked it on.                                  |
| `scripting`                 | Inject the user's script into that tab (the MV3 replacement for javascript: URLs).             |
| `storage`                   | Store the user's scripts and settings; sync them via Chrome profile sync.                      |
| `contextMenus`              | The "Run bookmarklet" right-click menu.                                                        |
| `userScripts`               | CSP-proof execution path for user-authored scripts; dormant until the user enables the toggle. |
| `bookmarks` (optional)      | Requested only when the user clicks "Import from bookmarks bar".                               |
| Host permissions (optional) | Requested per host when the user creates an auto-run rule, or globally if they opt in.         |

## Assets

- `icon-512.png` — store icon (512×512)
- `screenshot-1-palette.png`, `screenshot-2-manager.png`, `screenshot-3-settings.png` — 1280×800
- `promo-tile.png` — 440×280 small promo tile

All screenshots are captured from the real extension by `scripts/capture.mjs`.
