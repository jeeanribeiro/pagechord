import { test, expect } from './fixtures';
import data from '../lib/catalog.json' with { type: 'json' };
const base = 'http://localhost:43170/report.html';
test('42 packaged actions run against the same fixture and restore reversible effects', async ({
  context,
  extensionId,
}) => {
  const page = context.pages()[0]!;
  await page.goto(base);
  const ui = await context.newPage();
  await ui.goto('chrome-extension://' + extensionId + '/popup.html');
  await expect(ui.locator('.domain')).toBeVisible();
  const res = await ui.evaluate(async (items) => {
    const [tab] = await chrome.tabs.query({ url: 'http://localhost:43170/*' });
    const [injected] = await chrome.scripting.executeScript({
      target: { tabId: tab!.id! },
      func: () => location.href,
    });
    const target = { id: tab!.id, doc: injected!.documentId, ctx: { url: injected!.result } };
    const results: Record<string, string> = {};
    for (const a of items) {
      if (a.needs === 'selection')
        await chrome.scripting.executeScript({
          target: { tabId: tab!.id! },
          func: () => getSelection()?.selectAllChildren(document.querySelector('p')!),
        });
      const param = {
        value: a.key === 'replace' ? 'Northwind' : '',
        extra: 'Changed',
        selector: 'p',
      };
      const request = {
        type: 'action',
        target,
        action: { id: 'pc:' + a.key, kind: 'builtin' },
        param,
        test: true,
      };
      const r = await chrome.runtime.sendMessage(request);
      results[a.key] = r.ok ? r.data.text : 'ERR ' + r.error;
      if (r.data?.undo) await chrome.runtime.sendMessage(request);
    }
    return results;
  }, data);
  expect(Object.keys(res)).toHaveLength(42);
  const checks: Record<string, RegExp> = {
    markdown: /April sales/,
    clean: /report.html/,
    details: /Activity report/,
    tables: /Choose/,
    links: /#a/,
    products: /Lamp/,
    color: /ERR|^#/,
    palette: /rgb/,
    fonts: /px/,
    dimensions: /px/,
    images: /Sample/,
    contrast: /Pass/,
    json: /visits/,
    edit: /Editing/,
    outline: /2 links/,
    css: /display/,
    grid: /12-column/,
    semantic: /main/,
    reader: /Reader mode/,
    sticky: /Hidden/,
    reading: /min read/,
    typography: /Reading size/,
    focus: /focused/,
    wayback: /archive/,
    translate: /Northwind/,
    count: /3 words/,
    case: /NORTHWIND/,
    plain: /monthly/,
    quote: /Northwind/,
    replace: /Changed 1/,
    meta: /Activity report/,
    og: /Northwind/,
    headings: /April sales/,
    schema: /Lamp/,
    alt: /Sample/,
    canonical: /example.org/,
    speed: /1.5/,
    pip: /ERR|updated/,
    frame: /Start playing/,
    loop: /Loop/,
    gallery: /[Gg]allery/,
    media: /[Pp]aused/,
  };
  for (const a of data)
    await test.step(a.name, async () => expect(res[a.key], a.key).toMatch(checks[a.key]!));
  expect(res.tables).toContain('Choose');
  expect(res.outline).toContain('2 links');
  expect(res.products).toContain('Lamp');
  expect(res.frame).toContain('Start playing');
  expect(res.pip).toMatch(/ERR|updated/);
  await expect(page.locator('p')).toHaveText('Northwind monthly sales');
});
test('palettes follow keyboard, respect focused controls and preview the smaller table', async ({
  context,
  extensionId,
}) => {
  await context.pages()[0]!.goto(base);
  const ui = await context.newPage();
  await ui.goto('chrome-extension://' + extensionId + '/popup.html');
  await expect(ui.locator('.domain')).toBeVisible();
  const q = ui.getByTestId('palette-search');
  await q.focus();
  for (let i = 0; i < 14; i++) await q.press('ArrowDown');
  await expect(ui.locator('[aria-selected=true]')).toBeInViewport();
  await q.fill('csv');
  await expect(ui.getByTestId('palette-item').first()).toHaveAttribute(
    'data-name',
    'Export Tables',
  );
  await q.press('Enter');
  await ui.locator('.detail select').selectOption({ index: 1 });
  await expect(ui.locator('table')).toContainText('Express');
  await ui.keyboard.press('Escape');
  await q.fill('outline');
  const opened = context.waitForEvent('page');
  await ui.getByTestId('open-manager').focus();
  await ui.keyboard.press('Enter').catch((e) => {
    if (!ui.isClosed()) throw e;
  });
  await expect(await opened).toHaveURL(/manager\.html/);
  await expect(context.pages()[0]!.locator('html')).not.toHaveAttribute('data-bp-outline', '');
});
test('draft recovery, import conflict, slot labels and permissions', async ({
  context,
  extensionId,
}) => {
  await context.pages()[0]!.goto(base);
  const ui = await context.newPage();
  await ui.goto('chrome-extension://' + extensionId + '/manager.html');
  const name = ui.getByTestId('field-name');
  await ui.getByTestId('new-script').click();
  await name.fill('First');
  await ui.locator('#slot').selectOption({ index: 3 });
  await ui.getByTestId('save-script').click();
  await expect(ui.getByTestId('notice')).toContainText('Saved');
  await name.fill('Private draft');
  await ui.locator('[data-name="Export Tables"]').click();
  await ui.locator('[data-name="First"]').click();
  await expect(name).toHaveValue('Private draft');
  await ui.reload();
  await ui.locator('[data-name="First"]').click();
  await expect(name).toHaveValue('Private draft');
  await ui.getByRole('button', { name: 'Discard' }).click();
  await expect(name).toHaveValue('First');
  await expect(ui.locator('#slot option:checked')).toContainText('Not assigned');
  const bundle = await ui.evaluate(async () => {
    const obj = await chrome.storage.sync.get(null);
    return Object.entries(obj).find(([k]) => k.startsWith('script:'))![1] as Record<
      string,
      unknown
    >;
  });
  await ui.locator('input[type=file]').setInputFiles({
    name: 'sample.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ version: 1, scripts: [{ ...bundle, name: 'Restored' }] })),
  });
  await expect(ui.locator('.dialog select')).toHaveValue('Keep existing');
  await ui.locator('.dialog select').selectOption({ label: 'Replace' });
  await ui.getByText('Apply import').click();
  await expect(name).toHaveValue('Restored');
  await ui.getByTestId('test-run').click();
  await expect(ui.getByTestId('run-output')).toContainText(/Allow User Scripts|April sales/);
});
test('explicit target never follows focus or a new document', async ({ context, extensionId }) => {
  const a = context.pages()[0]!;
  await a.goto(base);
  const m = await context.newPage();
  await m.goto('chrome-extension://' + extensionId + '/manager.html');
  await m.locator('[data-name="Outline all links"]').click();
  const b = await context.newPage();
  await b.goto(base);
  await m.bringToFront();
  await m.getByTestId('test-run').click();
  await expect(a.locator('html')).toHaveAttribute('data-bp-outline', '');
  await expect(b.locator('html')).not.toHaveAttribute('data-bp-outline', '');
  await a.reload();
  await m.getByTestId('test-run').click();
  await expect(m.getByTestId('notice')).toBeVisible();
  await expect(a.locator('html')).not.toHaveAttribute('data-bp-outline', '');
});

test('builds an action offline, picks a live element, previews, undoes, saves and exports', async ({
  context,
  extensionId,
}) => {
  const page = context.pages()[0]!;
  await page.goto(base);
  const m = await context.newPage();
  const errors: string[] = [];
  m.on('pageerror', (e) => errors.push(e.message));
  await m.goto('chrome-extension://' + extensionId + '/manager.html');
  await m.getByRole('button', { name: 'Visual action', exact: true }).click();
  const pick = m.getByRole('button', { name: 'Pick an element' });
  await expect(pick).toBeEnabled();
  await context.setOffline(true);
  await m.getByTestId('field-name').fill('Hide subtitle');
  await pick.click();
  await expect(page.locator('div[style*="2147483646"]')).toBeAttached();
  await page.locator('p').click();
  await expect(m.getByLabel('CSS selector')).toHaveValue(/p/);
  await m.getByTestId('test-run').click();
  await expect(page.locator('p')).toBeHidden();
  await m.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('p')).toBeVisible();
  await m.getByTestId('save-script').click();
  await expect(m.getByTestId('notice')).toContainText('Saved');
  const dl = m.waitForEvent('download');
  await m.getByText('Export JSON', { exact: true }).click();
  const download = await dl;
  expect(download.suggestedFilename()).toBe('pagechord-actions.json');
  const parts = [];
  for await (const part of await download.createReadStream()) parts.push(part);
  expect(JSON.parse(Buffer.concat(parts).toString())).toMatchObject({
    version: 2,
    scripts: [{ name: 'Hide subtitle', recipe: { op: 'hide', host: 'localhost' } }],
  });
  expect(errors).toEqual([]);
});
