# PageChord 2.0.0

English (United States) · Productivity · Free · Public distribution

## Short description

Run 42 contextual page actions, create visual automations and manage your own JavaScript shortcuts.

## Store description

Press Alt+B on a web page to see what you can do with it. PageChord suggests tools for the tables, links, images, videos and selected text on the current page.

Turn a report into a spreadsheet. Choose the table you need, preview its rows and copy it to Sheets or download CSV or JSON. Inspect fonts, check image descriptions, review headings or turn a selection into a quote. Pin the actions you use most.

Build your own action without writing code. Pick an element, choose an operation and try it on the connected tab. Hide a banner, extract matching text or change a color. Save it for later and optionally limit it to a domain.

For developers, PageChord includes a JavaScript editor with syntax checks, templates, formatting, drafts, saved versions and test output. Review imports from your bookmarks or a JSON backup. Only run code you trust. Custom scripts require Allow User Scripts in Chrome's extension details.

Choose a light, dark or automatic theme and use a list or grid. Alt+Shift+B opens the floating palette on compatible sites. Chrome lets you change key assignments.

Free and open source. No PageChord account, analytics or ads. Built-in actions run in your browser. Chrome can sync small actions and preferences. Larger scripts, drafts and comparison results stay local. Automatic site rules are off initially and require site permission.

Requires desktop Chrome 138 or newer. Chrome restricts internal and protected pages. Media capture depends on the site's restrictions. On-device translation depends on Chrome availability and may require a language pack.

## Public links

- [Product and guides](https://jeanribeiro.dev/pagechord/)
- [Privacy policy](https://jeanribeiro.dev/pagechord/privacy/)
- [Support](https://github.com/jeeanribeiro/pagechord/issues)
- [Source](https://github.com/jeeanribeiro/pagechord)

## Single purpose

Run user-selected or user-configured page actions on the current web page.

## Permission justifications

| Permission           | Use                                                                                                                          |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| activeTab            | Read page context and apply an action on the tab where the user invoked PageChord.                                           |
| scripting            | Run packaged inspection and transformation functions on the selected document and display the floating palette.              |
| storage              | Keep the user's custom actions, preferences, drafts, history, rules and comparisons in Chrome storage.                       |
| contextMenus         | Provide right-click access to the palette and pinned actions.                                                                |
| userScripts          | Execute trusted JavaScript that the user writes or deliberately imports. The user must enable Chrome's user scripts setting. |
| bookmarks, optional  | Read the bookmark tree only when the user requests a scan for JavaScript bookmarks. Show candidates for review.              |
| Optional host access | Request only the site pattern chosen for a domain rule so an action can run after that site loads.                           |

## Data and code

The extension processes page content, URLs and selections in the browser. Chrome may synchronize user-authored actions and preferences according to profile settings. The developer receives no browsing or usage data. PageChord has no remote code feed. All built-in implementations, visual operations and UI assets are packaged. Only an explicit user choice opens a URL in the Internet Archive. Users control exports, bookmark imports and any custom scripts they run. See the privacy policy for local storage and external interactions.

## Reviewer notes

No account or credentials are required. Open the product page on a normal Chrome tab, select some text, invoke PageChord and search for Quote Selection. Search for Export Tables to preview the shortcuts table. Use Manage → Visual action to pick an element on that page, test Hide elements and undo it. New script offers a local example and prompts for Chrome's Allow User Scripts setting when necessary. Auto-run is disabled on fresh installs.

Use the 128 px icon from the manifest, the 440 × 280 promotional tile and the five 1280 × 800 screenshots in this directory. The screenshots use a sample report and a temporary library.
