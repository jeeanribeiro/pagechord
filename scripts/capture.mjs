import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import sharp from 'sharp';
const dir = path.resolve('.output/chrome-mv3-e2e');
const server = createServer((_, res) => {
  res.setHeader('content-type', 'text/html; charset=utf-8');
  res.end(readFileSync('e2e/pages/report.html'));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const ctx = await chromium.launchPersistentContext('', {
  viewport: { width: 1280, height: 800 },
  headless: true,
  channel: 'chromium',
  args: ['--disable-extensions-except=' + dir, '--load-extension=' + dir],
});
try {
  ctx.setDefaultTimeout(10000);
  const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker'));
  const root = 'chrome-extension://' + new URL(sw.url()).host + '/';
  const a = ctx.pages()[0];
  await a.goto('http://127.0.0.1:' + server.address().port + '/');
  const tab = await sw.evaluate(async () => (await chrome.tabs.query({ active: true }))[0].id);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log(e.message));
  await p.goto(root + 'popup.html?tab=' + tab);
  await p.locator('.domain').waitFor();
  await p.evaluate(() => document.fonts.ready);
  await p.locator('main').screenshot({ path: 'docs/assets/palette.png' });
  await p.getByText('Export Tables', { exact: true }).click();
  await p.locator('table').waitFor();
  await p.locator('main').screenshot({ path: 'docs/assets/tables.png' });
  const m = await ctx.newPage();
  await m.goto(root + 'manager.html?tab=' + tab);
  await m.getByTestId('new-script').click();
  await m.getByTestId('field-name').fill('List page headings');
  await m.locator('.cm-content').click();
  await m.keyboard.press('Control+a');
  await m.keyboard.insertText(
    "const headings = [...document.querySelectorAll('h1, h2, h3')];\n\nconst outline = headings.map((heading) => ({\n  level: heading.tagName,\n  title: heading.innerText.trim(),\n}));\n\nconsole.log(outline);\nreturn outline.length;",
  );
  await m.getByTestId('field-tags').fill('structure, writing');
  await m.getByTestId('save-script').click();
  await m.getByText(/Saved “List/).waitFor();
  await m.waitForTimeout(4000);
  await m.screenshot({ path: 'docs/assets/manager.png' });
  await m.getByText('Discover', { exact: true }).click();
  await m.screenshot({ path: 'docs/assets/discover.png' });
  await m.getByText('Settings', { exact: true }).click();
  await m.locator('.workspace select').first().selectOption('dark');
  await m.waitForTimeout(220);
  await m.screenshot({ path: 'docs/assets/settings.png' });
  await m.getByText('Visual action', { exact: true }).click();
  await m.getByPlaceholder('article h1').fill('header.sticky');
  await m.getByTestId('field-name').fill('Hide sticky header');
  await m.screenshot({ path: 'docs/assets/builder.png' });
  await m.setViewportSize({ width: 820, height: 700 });
  await m.screenshot({ path: 'docs/assets/narrow.png' });
  for (const [index, theme, heading, sub] of [
    ['1-palette', 'palette', 'One shortcut.', '42 page actions.'],
    ['2-manager', 'manager', 'Write your own', 'page actions.'],
    ['3-settings', 'settings', 'Your browser.', 'Your settings.'],
    ['4-tables', 'tables', 'Pick a table.', 'Take the data.'],
    ['5-discover', 'discover', 'Find your tools.', 'Skip the setup.'],
  ]) {
    const direct = ['manager', 'settings', 'discover'].includes(theme);
    if (direct) {
      await sharp('docs/assets/' + theme + '.png')
        .removeAlpha()
        .toFile('docs/store/screenshot-' + index + '.png');
      continue;
    }
    const label = await ctx.newPage();
    const image = readFileSync('docs/assets/' + theme + '.png').toString('base64');
    const icon = readFileSync('public/icon/128.png').toString('base64');
    await label.setContent(
      '<style>body{margin:0;display:flex;align-items:center;justify-content:center;gap:90px;height:800px;font:600 58px/1.12 Arial;letter-spacing:-3px;color:#201633;background:radial-gradient(ellipse at 100% 30%,#b5a4ff,transparent 65%),linear-gradient(135deg,#fbf9ff,#ddd4ff)}small{display:flex;align-items:center;gap:14px;font-size:29px;letter-spacing:-1.3px;margin-bottom:45px}b{color:#6039d1;font-weight:600}.screen{border-radius:18px;box-shadow:0 25px 80px #27106545}</style><div><small><img width="46" src="data:image/png;base64,' +
        icon +
        '">PageChord</small>' +
        heading +
        '<br><b>' +
        sub +
        '</b></div><img class="screen" src="data:image/png;base64,' +
        image +
        '">',
    );
    await label.screenshot({ path: 'docs/store/screenshot-' + index + '.png' });
    if (theme === 'palette') {
      await label.screenshot({ path: 'docs/assets/hero.png' });
      await label.setViewportSize({ width: 440, height: 280 });
      await label.setContent(
        '<style>body{display:grid;place-content:center;place-items:center;gap:12px;margin:0;height:280px;background:linear-gradient(135deg,#f4efff,#ccbfff);font:bold 38px Arial;letter-spacing:-2px;color:#23193b}small{font:18px Arial;letter-spacing:-.3px}</style><img width="75" src="data:image/png;base64,' +
          icon +
          '">PageChord<small>Powerful actions for every page.</small>',
      );
      await label.screenshot({ path: 'docs/store/promo-tile.png' });
    }
    await label.close();
  }
} finally {
  server.close();
  await ctx.close();
}
