import data from './catalog.json';
import { createBookmarklet, type Bookmarklet, type Recipe, type Settings } from './types';
import { getSettings, listScripts, getRules, saveScript, saveSettings, newId } from './storage';
import { fuzzyFilter } from './fuzzy';
export { data };
const byId = new Map(data.map((d) => ['pc:' + d.key, d]));
export interface Context {
  tables: number;
  links: number;
  images: number;
  article: boolean;
  media: number;
  video: number;
  product: boolean;
  selection: boolean;
  url: string;
  title: string;
}
export interface Target {
  id: number;
  doc: string;
  ctx: Context;
}
export interface Result {
  text: string;
  undo?: boolean;
  copy?: boolean;
  png?: string;
  tables?: string[][][];
  url?: string;
  selector?: string;
  logs?: string[];
}
export type Parameter = { value?: string; extra?: string; selector?: string; recipe?: Recipe };
export const built = (s: Bookmarklet) => s.kind === 'builtin';
export const slug = (s: Bookmarklet) => (built(s) ? s.id.slice(3) : '');
export async function library(): Promise<Bookmarklet[]> {
  const [saved, prefs] = await Promise.all([listScripts(), chrome.storage.sync.get('favorites')]);
  const merged = [
    ...saved,
    ...data.map((a) =>
      createBookmarklet({
        kind: 'builtin',
        id: 'pc:' + a.key,
        name: a.name,
        notes: a.notes,
        icon: a.icon,
        code: '',
        tags: [a.category, ...a.words.split(' ')],
        pinned: ['markdown', 'sticky'].includes(a.key),
        collection: a.category,
        updatedAt: 0,
      }),
    ),
  ];
  const counts = await chrome.storage.local.get(merged.map((s) => 'usage:' + s.id));
  for (const item of merged) {
    const u = counts['usage:' + item.id] as { count: number; at: number } | undefined;
    if (u) {
      item.runCount = u.count;
      item.lastRunAt = u.at;
    }
    if (built(item))
      item.pinned = (prefs.favorites as Record<string, boolean>)?.[item.id] ?? item.pinned;
  }
  return merged;
}
export async function pin(s: Bookmarklet) {
  if (built(s)) {
    const { favorites } = await chrome.storage.sync.get('favorites');
    await chrome.storage.sync.set({ favorites: { ...(favorites as object), [s.id]: !s.pinned } });
  } else await saveScript({ ...s, pinned: !s.pinned, updatedAt: Date.now() });
}
export function theme(s: Settings) {
  document.documentElement.style.colorScheme =
    s.theme === 'light' || s.theme === 'dark' ? s.theme : 'light dark';
}
export async function toggleGrid() {
  const s = await getSettings();
  await saveSettings({ ...s, grid: !s.grid });
  return !s.grid;
}
export function contextInfo(s: Bookmarklet, c?: Context) {
  const k = byId.get(s.id)?.needs;
  if (!k || !c) return '';
  const v = c[k as keyof Context];
  if (!v) return '';
  return typeof v === 'number'
    ? v +
        ' ' +
        (v === 1
          ? {
              media: 'media item',
              video: 'video',
              tables: 'table',
              images: 'image',
              links: 'link',
            }[k] || k
          : {
              media: 'media items',
              video: 'videos',
              tables: 'tables',
              images: 'images',
              links: 'links',
            }[k] || k) +
        ' found'
    : s.notes;
}
export function unavailable(s: Bookmarklet, c?: Context) {
  if (s.missing) return 'Code unavailable on this device';
  if (!c) return 'Open PageChord on a web page';
  if (s.recipe?.host && s.recipe.host !== new URL(c.url).hostname)
    return 'Only on ' + s.recipe.host;
  const k = byId.get(s.id)?.needs;
  return k && !c[k as keyof Context]
    ? k === 'selection'
      ? 'Select text first'
      : 'Requires ' + k + ' on this page'
    : '';
}
export function rank(actions: Bookmarklet[], q: string, c?: Context) {
  const groups = ['On this page', 'Pinned', 'Recent', 'All actions', 'Unavailable here'];
  const recent = actions
    .filter((s) => s.lastRunAt)
    .sort((a, b) => (b.lastRunAt || 0) - (a.lastRunAt || 0))
    .slice(0, 4);
  let featured = 0;
  const list = fuzzyFilter(actions, q, (s) =>
    [s.name, ...s.tags, s.collection || ''].join(' '),
  ).map((row) => {
    const item = row.item,
      info = contextInfo(item, c),
      reason = unavailable(item, c);
    const group = reason
      ? 4
      : item.pinned
        ? 1
        : info && featured++ < 3
          ? 0
          : recent.includes(item)
            ? 2
            : 3;
    return { ...row, group, reason, info, label: q.trim() ? 'Results' : groups[group] };
  });
  if (q.trim()) {
    const query = q.trim().toLowerCase();
    for (const row of list) {
      if (row.item.name.toLowerCase() === query) row.score += 100;
      else if (row.item.tags.some((tag) => tag.toLowerCase() === query)) row.score += 50;
      else if (row.item.name.toLowerCase().includes(query)) row.score += 30;
    }
    list.sort((a, b) => b.score - a.score);
  }
  if (!q.trim())
    list.sort(
      (a, b) =>
        a.group - b.group ||
        (a.group === 2
          ? (b.item.lastRunAt || 0) - (a.item.lastRunAt || 0)
          : Number(b.item.pinned) - Number(a.item.pinned) || b.item.runCount - a.item.runCount),
    );
  return list;
}
export async function migrate() {
  const local = await chrome.storage.local.get('schema');
  if (local.schema === 2) return;
  const scripts = await listScripts();
  const legacy = await chrome.storage.sync.get(['rules', 'settings', 'seeded']);
  if (scripts.length || Object.keys(legacy).length)
    await chrome.storage.local.set({
      backupV1: {
        version: 1,
        scripts,
        rules: await getRules(),
        settings: await getSettings(),
        exportedAt: new Date().toISOString(),
      },
    });
  await chrome.storage.local.set({ schema: 2 });
}
export function blank(recipe?: Recipe) {
  return createBookmarklet({
    id: newId(),
    name: recipe ? 'New visual action' : 'New script',
    kind: recipe ? 'visual' : 'script',
    recipe,
    code: recipe ? '' : 'console.log(document.title);',
    icon: recipe ? 'Wand' : 'CodeXml',
  });
}
export function recipeCode(r: Recipe) {
  const operations = {
    hide: "el.style.display = 'none';",
    replace: 'el.textContent = value;',
    style: 'el.style.color = value;',
    copy: 'return navigator.clipboard.writeText(el.innerText);',
    extract: "return navigator.clipboard.writeText(nodes.map(n => n.innerText).join('\\n'));",
  };
  return [
    '(async () => {',
    r.host ? '  if (location.hostname !== ' + JSON.stringify(r.host) + ') return;' : '',
    '  const nodes = [...document.querySelectorAll(' + JSON.stringify(r.selector) + ')];',
    '  const value = ' + JSON.stringify(r.value) + ';',
    '  for (const el of nodes) { ' + operations[r.op] + ' }',
    '})();',
  ].join('\n');
}
export function download(text: string, name: string, mime = 'application/json') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: mime }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export function tableText(rows: string[][], format: string) {
  if (format === 'json') return JSON.stringify(rows, null, 2);
  return rows
    .map((row) =>
      row
        .map((cell) => {
          const text = /^[\s]*[=+@-]/.test(cell) ? "'" + cell : cell;
          return format === 'csv'
            ? '"' + text.replaceAll('"', '""') + '"'
            : text.replace(/[\r\n\t]/g, ' ');
        })
        .join(format === 'csv' ? ',' : '\t'),
    )
    .join('\r\n');
}
export function errorText(e: unknown) {
  const m = e instanceof Error ? e.message : String(e);
  return /Cannot access|permission to access|extensions gallery|No tab with id|No document with/.test(
    m,
  )
    ? 'This tab is unavailable. Open PageChord on a regular page to grant temporary access.'
    : m;
}
export async function target(id?: number): Promise<Target> {
  if (!id) throw Error('Choose a page to continue.');
  const [r] = await chrome.scripting.executeScript({
    target: { tabId: id },
    func: () => {
      const n = (css: string) => document.querySelectorAll(css).length;
      return {
        url: location.href,
        title: document.title,
        tables: n('table'),
        links: n('a[href]'),
        video: n('video'),
        media: n('audio,video'),
        article: !!n('article,main p'),
        images: n('img'),
        product:
          !!n(
            '[itemtype*="Product"],meta[property="product:price:amount"],meta[property="og:type"][content*="product"]',
          ) ||
          [...document.querySelectorAll('script[type="application/ld+json"]')].some((el) =>
            /"Product"/i.test(el.textContent || ''),
          ),
        selection: !!getSelection()?.toString().trim(),
      };
    },
  });
  if (!r?.documentId || !r.result) throw Error('The page is no longer available.');
  return { id, doc: r.documentId, ctx: r.result };
}
export async function run(
  t: Target,
  s: Bookmarklet,
  param: Parameter = {},
  test = false,
): Promise<Result> {
  const res = await chrome.runtime.sendMessage({
    type: 'action',
    target: t,
    action: s,
    param,
    test,
  });
  if (!res?.ok) throw Error(res?.error || 'The action was interrupted.');
  return res.data;
}
export function managerUrl(tab?: Target, edit?: string) {
  const u = new URL(chrome.runtime.getURL('manager.html'));
  if (tab) {
    u.searchParams.set('tab', String(tab.id));
    u.searchParams.set('doc', tab.doc);
  }
  if (edit) u.hash = '/edit/' + encodeURIComponent(edit);
  return u.href;
}
