import {
  mkdirSync as mkdir,
  writeFileSync as write,
  readFileSync as read,
  copyFileSync as cp,
  readdirSync,
} from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
const dir = process.argv[2] || '.output/website/pagechord';
const url = 'https://jeanribeiro.dev/pagechord/',
  gh = 'https://github.com/jeeanribeiro/pagechord';
const list = JSON.parse(read('lib/catalog.json', 'utf8'));
const examples = read('web/examples.txt', 'utf8').trim().split(/\r?\n/);
if (examples.length !== 42) throw Error('Each action needs a guide.');
mkdir(dir, { recursive: true });
for (const [f, t] of [
  ['public/icon/pagechord.svg', 'mark.svg'],
  ['lib/catalog.json', 'actions.json'],
  ['node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2', 'inter.woff2'],
  ['node_modules/@fontsource-variable/inter/LICENSE', 'Inter-LICENSE.txt'],
  ['node_modules/@lucide/svelte/LICENSE', 'Lucide-LICENSE.txt'],
  ['web/site.css', 'site.css'],
  ['web/demo.js', 'demo.js'],
])
  cp(f, path.join(dir, t));
const iconsDir = 'node_modules/@lucide/svelte/dist/icons';
const files = readdirSync(iconsDir);
function icon(name) {
  let file = files.find(
    (s) => s.endsWith('.svelte') && s.split('.')[0].replaceAll('-', '') === name.toLowerCase(),
  );
  if (!file) {
    const alias = files.find(
      (s) => s.endsWith('.js') && s.split('.')[0].replaceAll('-', '') === name.toLowerCase(),
    );
    if (alias) file = read(path.join(iconsDir, alias), 'utf8').match(/\.\/([^"']+\.svelte)/)?.[1];
  }
  if (!file) throw Error(name);
  const source = read(path.join(iconsDir, file), 'utf8');
  const data = JSON.parse(source.match(/__iconData = (.+?);/)[1]);
  return (
    '<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
    data.node
      .map(
        ([tag, attrs]) =>
          '<' +
          tag +
          ' ' +
          Object.entries(attrs)
            .map(([k, v]) => k + '="' + v + '"')
            .join(' ') +
          '/>',
      )
      .join('') +
    '</svg>'
  );
}
const brand =
  '<a class="brand" href="/pagechord/"><img src="/pagechord/mark.svg" width="34" height="34" alt="">PageChord</a>';
const nav =
  '<header>' +
  brand +
  '<nav><a href="/pagechord/#actions">Actions</a><a href="/pagechord/#guide">Guide</a><a href="/pagechord/#faq">FAQ</a></nav><a class="btn" href="' +
  gh +
  '">GitHub ' +
  icon('ArrowUpRight') +
  '</a></header>';
const install =
  '<a class="btn primary" href="' +
  gh +
  '/releases/latest/download/pagechord-2.0.0-chrome.zip">' +
  icon('Download') +
  'Download for Chrome</a>';
const footer =
  '<footer>' +
  brand +
  '<a href="/pagechord/privacy/">Privacy</a><a href="' +
  gh +
  '/issues">Support</a><a href="https://jeanribeiro.dev/">Jean Ribeiro</a></footer>';
function page(slug, title, desc, body, js = false) {
  const base = path.join(dir, slug);
  mkdir(base, { recursive: true });
  const canonical = url + slug;
  const schema = js
    ? {
        '@type': 'SoftwareApplication',
        operatingSystem: 'Chrome desktop',
        applicationCategory: 'BrowserApplication',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        softwareVersion: '2.0.0',
        name: 'PageChord',
      }
    : { '@type': 'WebPage', name: title };
  write(
    path.join(base, 'index.html'),
    '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' +
      title +
      '</title><meta name="description" content="' +
      desc +
      '"><link rel="canonical" href="' +
      canonical +
      '"><meta property="og:url" content="' +
      canonical +
      '"><meta property="og:title" content="' +
      title +
      '"><meta property="og:description" content="' +
      desc +
      '"><meta property="og:image" content="' +
      url +
      'og.png"><meta name="twitter:card" content="summary_large_image"><meta property="og:type" content="website"><link rel="icon" href="/pagechord/mark.svg"><link rel="stylesheet" href="/pagechord/site.css"><script type="application/ld+json">' +
      JSON.stringify({
        '@context': 'https://schema.org',
        ...schema,
        description: desc,
        url: canonical,
      }) +
      '</script></head><body>' +
      nav +
      '<main>' +
      body +
      '</main>' +
      footer +
      (js ? '<script src="/pagechord/demo.js"></script>' : '') +
      '</body></html>',
  );
}
const row = (a) =>
  '<a href="/pagechord/actions/' +
  a.key +
  '/" class="card" data-category="' +
  a.category +
  '" data-search="' +
  a.words +
  '"><span class="ico">' +
  icon(a.icon) +
  '</span><span><strong>' +
  a.name +
  '</strong><small>' +
  a.notes +
  '</small></span>' +
  icon('ChevronRight') +
  '</a>';
for (const [i, a] of list.entries()) {
  const [use, tip] = examples[i].split('|');
  const context =
    {
      tables: 'a report with a standard HTML table',
      product: 'a product page with structured offers',
      article: 'a page with an article or main section',
      video: 'a page with an HTML video',
      media: 'a page with a video or audio player',
      images: 'a page containing images',
      links: 'a page with links',
      selection: 'a page and select some text',
    }[a.needs] || 'a regular web page';
  page(
    'actions/' + a.key + '/',
    a.name + ' for Chrome · PageChord',
    a.notes,
    '<article><a class="crumb" href="/pagechord/#actions">All actions / ' +
      a.category +
      '</a><div class="ico">' +
      icon(a.icon) +
      '</div><h1>' +
      a.name +
      '</h1><p class="lead">' +
      a.notes +
      '</p><h2>How to use it</h2><ol><li>Open ' +
      context +
      '.</li><li>Press <kbd>Alt</kbd> + <kbd>B</kbd> or click PageChord. Search for <b>' +
      a.name +
      '</b> and press Enter.</li><li>' +
      use +
      '</li></ol><aside>' +
      tip +
      '</aside><h2>Related actions</h2>' +
      list
        .filter((b) => b.category === a.category && b !== a)
        .slice(0, 2)
        .map(row)
        .join('') +
      '<div class="ctas">' +
      install +
      '<a href="/pagechord/#install">Install guide</a></div></article>',
  );
}
const privacy = read('PRIVACY.md', 'utf8')
  .split(/\r?\n\r?\n/)
  .map((t) =>
    t.startsWith('# ')
      ? '<h1>' + t.slice(2) + '</h1>'
      : t.startsWith('## ')
        ? '<h2>' + t.slice(3) + '</h2>'
        : '<p>' + t + '</p>',
  )
  .join('');
page(
  'privacy/',
  'Privacy · PageChord',
  'What PageChord stores and how Chrome permissions work.',
  '<article>' + privacy + '</article>',
);
const main = read('web/home.html', 'utf8')
  .replaceAll('@brand', brand)
  .replaceAll('@install', install)
  .replace('@catalog', list.map(row).join(''))
  .replace(
    '@filters',
    ['All', ...new Set(list.map((a) => a.category))]
      .map((t, i) => '<button aria-pressed="' + (i === 0) + '">' + t + '</button>')
      .join(''),
  )
  .replaceAll(/@icon\((\w+)\)/g, (_, n) => icon(n));
page(
  '',
  'PageChord · 42 page actions for Chrome',
  'Export tables, inspect designs and create custom actions with a local-first command palette. Free and open source for Chrome.',
  main,
  true,
);
write(
  path.join(dir, 'index.md'),
  '# PageChord\n\nOpen-source page actions for desktop Chrome 138 and later. Press Alt+B on a page. The palette surfaces matching actions. Visit ' +
    url +
    '#install for installation.\n\n' +
    list.map((a) => '- [' + a.name + '](' + url + 'actions/' + a.key + '/): ' + a.notes).join('\n'),
);
const mark = await sharp('public/icon/pagechord.svg', { density: 240 })
  .resize(120)
  .png()
  .toBuffer();
const og =
  '<svg width="1200" height="630" xmlns="http://www.w3.org/2000/svg"><rect width="1200" height="630" fill="#171329"/><g font-family="Arial,sans-serif" fill="white"><text x="96" y="347" font-size="110" font-weight="bold">PageChord</text><text x="100" y="438" fill="#cabaff" font-size="50">Powerful actions for every page.</text></g>' +
  Array.from(
    { length: 48 },
    (_, i) =>
      '<path d="M 500 -100 Q ' +
      (840 + i * 6) +
      ' ' +
      (200 + i * 1.7) +
      ' 1300 ' +
      (110 + i * 8) +
      '" stroke="#9272fb" opacity=".6" fill="none"/>',
  ).join('') +
  '</svg>';
await sharp(Buffer.from(og))
  .composite([{ input: mark, top: 92, left: 98 }])
  .png()
  .toFile(path.join(dir, 'og.png'));
