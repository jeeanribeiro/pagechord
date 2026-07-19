import type { Bookmarklet } from './types';
import { createBookmarklet } from './types';

/**
 * Starter gallery: a curated set of genuinely useful bookmarklets seeded on
 * first install so the extension is valuable in the first thirty seconds.
 * Everything runs locally; none of these scripts load remote code.
 */

export interface GalleryEntry {
  name: string;
  icon: string;
  tags: string[];
  notes: string;
  code: string;
  pinned?: boolean;
}

export const STARTER_GALLERY: GalleryEntry[] = [
  {
    name: 'Outline all links',
    icon: '\u{1F517}',
    tags: ['dev', 'a11y'],
    notes: 'Toggles a dashed outline around every link so you can audit link targets at a glance.',
    pinned: true,
    code: `(() => {
  const attr = 'data-bp-outline';
  const on = document.documentElement.hasAttribute(attr);
  for (const a of document.querySelectorAll('a[href]')) {
    a.style.outline = on ? '' : '2px dashed #e11d92';
    a.style.outlineOffset = on ? '' : '2px';
  }
  document.documentElement.toggleAttribute(attr, !on);
  console.log('[Bookmarklet+] ' + (on ? 'Outlines removed' : 'Outlined ' + document.querySelectorAll('a[href]').length + ' links'));
})();`,
  },
  {
    name: 'Zap sticky elements',
    icon: '\u{26A1}',
    tags: ['reading', 'cleanup'],
    notes:
      'Hides fixed and sticky bars (cookie walls, floating headers, chat blobs) that cover content.',
    pinned: true,
    code: `(() => {
  let zapped = 0;
  for (const el of document.querySelectorAll('body *')) {
    const pos = getComputedStyle(el).position;
    if (pos === 'fixed' || pos === 'sticky') {
      el.style.setProperty('display', 'none', 'important');
      zapped++;
    }
  }
  document.documentElement.style.setProperty('scroll-padding-top', '0', 'important');
  console.log('[Bookmarklet+] Zapped ' + zapped + ' sticky/fixed elements');
})();`,
  },
  {
    name: 'Copy page as Markdown link',
    icon: '\u{1F4CB}',
    tags: ['writing', 'clipboard'],
    notes:
      'Copies "[Title](URL)" plus any selected text as a blockquote. Falls back to a prompt when the clipboard is unavailable.',
    pinned: true,
    code: `(() => {
  const title = document.title.trim() || location.hostname;
  let md = '[' + title.replace(/([\\[\\]])/g, '\\\\$1') + '](' + location.href + ')';
  const sel = String(getSelection()).trim();
  if (sel) md += '\\n\\n> ' + sel.split('\\n').join('\\n> ');
  const done = () => console.log('[Bookmarklet+] Copied as Markdown');
  if (navigator.clipboard) navigator.clipboard.writeText(md).then(done, () => prompt('Copy:', md));
  else prompt('Copy:', md);
})();`,
  },
  {
    name: 'Pick a color',
    icon: '\u{1F3A8}',
    tags: ['design'],
    notes: 'Opens the native eyedropper and copies the picked pixel color as hex (Chromium only).',
    code: `(async () => {
  if (!window.EyeDropper) { alert('EyeDropper is not supported in this browser.'); return; }
  try {
    const { sRGBHex } = await new EyeDropper().open();
    console.log('[Bookmarklet+] Picked ' + sRGBHex);
    try { await navigator.clipboard.writeText(sRGBHex); } catch { prompt('Picked color:', sRGBHex); }
  } catch { /* user cancelled */ }
})();`,
  },
  {
    name: 'Reading time',
    icon: '\u{23F1}',
    tags: ['reading'],
    notes: 'Estimates how long the page takes to read at 220 words per minute.',
    code: `(() => {
  const words = (document.body.innerText.match(/\\S+/g) || []).length;
  const minutes = Math.max(1, Math.round(words / 220));
  alert(words.toLocaleString() + ' words \\u2248 ' + minutes + ' min read');
})();`,
  },
  {
    name: 'Edit this page',
    icon: '\u{270F}',
    tags: ['fun', 'dev'],
    notes: 'Toggles designMode so you can click into any text on the page and rewrite it.',
    code: `(() => {
  const on = document.designMode === 'on';
  document.designMode = on ? 'off' : 'on';
  console.log('[Bookmarklet+] designMode ' + document.designMode);
})();`,
  },
  {
    name: 'Wayback Machine',
    icon: '\u{1F570}',
    tags: ['research'],
    notes: 'Opens the current page in the Internet Archive to find cached and historical versions.',
    code: `location.href = 'https://web.archive.org/web/*/' + location.href;`,
  },
  {
    name: 'Show password fields',
    icon: '\u{1F513}',
    tags: ['forms'],
    notes: 'Toggles password inputs to plain text so you can verify what you typed.',
    code: `(() => {
  let n = 0;
  for (const input of document.querySelectorAll('input[type=password], input[data-bp-pw]')) {
    if (input.type === 'password') { input.type = 'text'; input.setAttribute('data-bp-pw', '1'); n++; }
    else if (input.hasAttribute('data-bp-pw')) { input.type = 'password'; input.removeAttribute('data-bp-pw'); }
  }
  console.log('[Bookmarklet+] Revealed ' + n + ' password fields');
})();`,
  },
  {
    name: 'Table to CSV',
    icon: '\u{1F4CA}',
    tags: ['data', 'clipboard'],
    notes: 'Converts the largest table on the page to CSV and copies it.',
    code: `(() => {
  const tables = [...document.querySelectorAll('table')];
  if (!tables.length) { alert('No tables found on this page.'); return; }
  const table = tables.sort((a, b) => b.rows.length - a.rows.length)[0];
  const esc = (s) => '"' + s.trim().replace(/"/g, '""') + '"';
  const csv = [...table.rows].map((row) => [...row.cells].map((c) => esc(c.innerText)).join(',')).join('\\n');
  const done = () => console.log('[Bookmarklet+] Copied ' + table.rows.length + ' rows as CSV');
  if (navigator.clipboard) navigator.clipboard.writeText(csv).then(done, () => prompt('Copy CSV:', csv));
  else prompt('Copy CSV:', csv);
})();`,
  },
  {
    name: 'Media speed cycle',
    icon: '\u{1F3AC}',
    tags: ['video'],
    notes: 'Cycles every video/audio element between 1x, 1.5x, and 2x playback speed.',
    code: `(() => {
  const media = document.querySelectorAll('video, audio');
  if (!media.length) { alert('No media elements found.'); return; }
  const next = { '1': 1.5, '1.5': 2, '2': 1 };
  for (const el of media) el.playbackRate = next[String(el.playbackRate)] || 1;
  console.log('[Bookmarklet+] Playback speed: ' + media[0].playbackRate + 'x');
})();`,
  },
];

/** Materializes gallery entries into Bookmarklets ready to store. */
export function galleryScripts(
  idFor: (entry: GalleryEntry) => string,
  now = Date.now(),
): Bookmarklet[] {
  return STARTER_GALLERY.map((entry) =>
    createBookmarklet({
      id: idFor(entry),
      name: entry.name,
      icon: entry.icon,
      tags: entry.tags,
      notes: entry.notes,
      code: entry.code,
      pinned: entry.pinned === true,
      createdAt: now,
      updatedAt: now,
    }),
  );
}
