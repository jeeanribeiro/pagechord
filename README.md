# PageChord

**Powerful actions for every page.** Run 42 built-in tools on the page in front of you, build visual actions and keep your own JavaScript shortcuts in one library. Free and open source for desktop Chrome 138 and later.

[Try the demo and browse all 42 actions](https://jeanribeiro.dev/pagechord/) · [Download the ZIP](https://github.com/jeeanribeiro/pagechord/releases/latest) · [Privacy](PRIVACY.md)

![PageChord command palette over a report](docs/assets/hero.png)

## Try it in a minute

1. Download the Chrome ZIP from the [latest release](https://github.com/jeeanribeiro/pagechord/releases/latest). Extract it into a folder you can keep.
2. Open `chrome://extensions`, enable **Developer mode** and choose **Load unpacked**. Select the folder containing `manifest.json`.
3. Open a normal web page, press **Alt+B** or click the extension icon and search for an action. On a report, type **csv**, choose **Export Tables**, preview a table and copy it to a spreadsheet.
4. Pin your favorite actions with the star. Select **Manage** to open your library, create actions or change the theme.

To update an unpacked copy, back up your actions first. Replace the files in the same folder, then click **Reload** on the extension card. Removing an installation can erase its local data.

## What can I do?

| Category     | Try this                                                                            |
| ------------ | ----------------------------------------------------------------------------------- |
| Productivity | Compare product prices from public metadata, extract links or export tables.        |
| Design       | Sample colors, inspect dimensions and check text contrast on solid backgrounds.     |
| Development  | Explore CSS, visualize a grid or inspect JSON and semantic elements.                |
| Reading      | Focus on one paragraph, hide sticky elements or adjust typography.                  |
| Text         | Turn selected text into a quote or translate it with Chrome's on-device translator. |
| SEO          | Review heading levels, canonical URLs, image descriptions and structured data.      |
| Media        | Change playback speed, loop videos and capture a frame when the page permits it.    |

![Choosing a table from the page](docs/assets/tables.png)

## Make a reusable action

Open the palette on the target site and choose **Manage → Visual action**. Click **Pick an element** and select it on the page. Choose an operation and review the domain. **Test run** previews it on the connected tab. Use **Undo** for reversible changes. Save a name and icon you will recognize.

![The visual action builder](docs/assets/builder.png)

## Custom actions

For JavaScript, start with **New script** or make a JavaScript copy of a visual action. Enable **Allow User Scripts** in Chrome's PageChord details to run custom code. Built-in actions and visual recipes work without this switch. Only use code you trust. You can use `params` for the parameter field, log values to the test console and return a promise. For example, this script reports how many links match your input.

```js
const matches = [...document.links].filter((a) => a.href.includes(params));
console.log(document.title);
return matches.length;
```

PageChord keeps drafts and up to 20 previous saved versions locally. Check the target tab before running a script. If you navigate to a new document, reconnect first. You can add a site rule in **Automations**. Automatic execution starts off and requires permission for the matching site.

## Shortcuts

| Default                  | Action                                                   |
| ------------------------ | -------------------------------------------------------- |
| Alt+B                    | Open the palette                                         |
| Alt+Shift+B              | Open a floating palette on the page                      |
| ↑, ↓, Enter              | Navigate results and run the selected action from search |
| Ctrl+Enter or Cmd+Enter  | Open the selected action in the manager                  |
| Esc                      | Return, clear the search or close                        |
| Ctrl+S or Cmd+S          | Save the current edit                                    |
| Alt+Shift+1, Alt+Shift+2 | Run the actions assigned to the first two slots          |

Chrome can reserve a shortcut or leave it unassigned. Review actual bindings and assign slots 3 and 4 at `chrome://extensions/shortcuts`.

## Moving from Bookmarklet Plus 1.0.1

In-place updates under the same extension ID retain your scripts, favorites, slots, rules and settings. An upgrade stores a local snapshot of the existing library. In **Settings**, use **Export pre-upgrade backup** to download that snapshot.

If you install in another folder, profile or distribution channel, the extension ID and storage may change. Export JSON from the old installation on the device with the complete script bodies **before removing it**. Use **Import JSON** in PageChord and review each conflict. Version 1 and 2 files are supported. Imported rules are opt-in and initially disabled. Export JSON includes custom actions and rules. Browser shortcuts, local history, drafts, built-in pins and personal settings stay with your installation.

## Limits and data

Chrome restricts internal pages, the Web Store and some embedded content. Actions inspect the top document. Protected or cross-origin video can prevent frame capture. Translation depends on supported languages, Chrome profile and local model availability. Opening an archive snapshot leaves the browser page for the Internet Archive. Other local tools can work offline on loaded pages. Reload to reset page edits. Changes made by arbitrary scripts cannot be undone automatically.

Small actions use Chrome sync storage. Large bodies and overflow records can stay local. A missing body on another device cannot run or overwrite its original. Back up from the device with the complete library. See [Privacy](PRIVACY.md).

## Development

Use Node.js 24+ and pnpm 10.29.3.

```sh
pnpm install --frozen-lockfile
pnpm dev
pnpm lint
pnpm check
pnpm test
pnpm exec playwright install chromium
pnpm e2e
pnpm build
pnpm zip
```

The unpacked production build is in `.output/chrome-mv3`. The e2e build has separate localhost permissions for fixtures. Use the production ZIP for distribution.

[Architecture](ARCHITECTURE.md) · [Contributing](CONTRIBUTING.md) · [Release checklist](RELEASING.md) · [MIT license](LICENSE)
