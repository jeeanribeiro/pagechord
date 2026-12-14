import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

const SERVER = 'http://localhost:43170';

async function openPopup(page: Page, extensionId: string) {
  await page.goto(`chrome-extension://${extensionId}/popup.html`);
  await expect(page.locator('.domain')).toBeVisible();
}

async function runFromPalette(popup: Page, query: string) {
  await popup.getByTestId('palette-search').fill(query);
  await expect(popup.getByTestId('palette-item').first()).toBeVisible();
  await popup.keyboard.press('Enter');
}

test('opens the packaged catalog on a clean install', async ({ context, extensionId }) => {
  if (context.pages()[0]?.url() === 'about:blank')
    await context.pages()[0]?.goto(SERVER + '/plain.html');
  const popup = await context.newPage();
  await openPopup(popup, extensionId);

  const items = popup.getByTestId('palette-item');
  await expect(items.first()).toBeVisible();
  expect(await items.count()).toBeGreaterThanOrEqual(10);
  await expect(
    popup.getByTestId('palette-item').filter({ hasText: 'Outline all links' }),
  ).toBeVisible();
  // Pinned section renders on top.
  await expect(popup.getByText('Pinned', { exact: true })).toBeVisible();
});

test('palette fuzzy search narrows and ranks results', async ({ context, extensionId }) => {
  if (context.pages()[0]?.url() === 'about:blank')
    await context.pages()[0]?.goto(SERVER + '/plain.html');
  const popup = await context.newPage();
  await openPopup(popup, extensionId);

  await popup.getByTestId('palette-search').fill('outl');
  const items = popup.getByTestId('palette-item');
  await expect(items.first()).toHaveAttribute('data-name', 'Outline all links');
});

test('runs the packaged outline action on the current page from the palette', async ({
  context,
  extensionId,
}) => {
  const page = context.pages()[0] ?? (await context.newPage());
  await page.goto(`${SERVER}/plain.html`);

  if (context.pages()[0]?.url() === 'about:blank')
    await context.pages()[0]?.goto(SERVER + '/plain.html');
  const popup = await context.newPage();
  await openPopup(popup, extensionId);
  await runFromPalette(popup, 'outline');

  await expect
    .poll(() => page.evaluate(() => document.documentElement.hasAttribute('data-bp-outline')), {
      timeout: 10_000,
    })
    .toBe(true);
  const outlined = await page.$$eval('a[href]', (links) =>
    links.every((a) => (a as HTMLElement).style.outline.includes('dashed')),
  );
  expect(outlined).toBe(true);
});

test('runs where the page CSP blocks javascript: URLs', async ({ context, extensionId }) => {
  const page = context.pages()[0] ?? (await context.newPage());
  await page.goto(`${SERVER}/csp.html`);

  // Sanity: this page really blocks javascript: URL navigation.
  const cspHeader = await page.evaluate(async () => {
    const res = await fetch(location.href);
    return res.headers.get('content-security-policy') ?? '';
  });
  expect(cspHeader).toContain("script-src 'self'");

  if (context.pages()[0]?.url() === 'about:blank')
    await context.pages()[0]?.goto(SERVER + '/plain.html');
  const popup = await context.newPage();
  await openPopup(popup, extensionId);
  await runFromPalette(popup, 'outline');

  await expect
    .poll(() => page.evaluate(() => document.documentElement.hasAttribute('data-bp-outline')), {
      timeout: 10_000,
    })
    .toBe(true);
});

test('bundled actions work on strict CSP pages', async ({ context, extensionId }) => {
  const page = context.pages()[0] ?? (await context.newPage());
  await page.goto(`${SERVER}/strict.html`);

  if (context.pages()[0]?.url() === 'about:blank')
    await context.pages()[0]?.goto(SERVER + '/plain.html');
  const popup = await context.newPage();
  await openPopup(popup, extensionId);

  await runFromPalette(popup, 'outline');
  await expect
    .poll(() => page.evaluate(() => document.documentElement.hasAttribute('data-bp-outline')))
    .toBe(true);
});

test('manager edits a script and persists the change', async ({ context, extensionId }) => {
  const page = context.pages()[0] ?? (await context.newPage());
  await page.goto(`${SERVER}/plain.html`);

  const manager = await context.newPage();
  await manager.goto(`chrome-extension://${extensionId}/manager.html`);
  await manager.getByTestId('new-script').click();

  // CodeMirror is mounted with the script source.
  await expect(manager.locator('.cm-editor')).toBeVisible();
  await manager.locator('.cm-content').click();
  await manager.keyboard.press('Control+a');
  await manager.keyboard.type('console.log(42)');
  await expect(manager.locator('.cm-content')).toHaveText('console.log(42)');

  await manager.getByTestId('field-name').fill('Reading time (edited)');
  await manager.getByTestId('save-script').click();
  await expect(manager.getByTestId('notice')).toContainText('Saved');

  await manager.reload();
  await expect(
    manager.getByTestId('script-item').filter({ hasText: 'Reading time (edited)' }),
  ).toBeVisible();
});

test('manager test-run returns output from the target tab', async ({ context, extensionId }) => {
  const page = context.pages()[0] ?? (await context.newPage());
  await page.goto(`${SERVER}/plain.html`);

  const manager = await context.newPage();
  await manager.goto(`chrome-extension://${extensionId}/manager.html`);
  await manager.getByTestId('script-item').filter({ hasText: 'Outline all links' }).click();
  await manager.getByTestId('test-run').click();

  const output = manager.getByTestId('run-output');
  await expect(output).toContainText('links', { timeout: 10_000 });
  await expect(output).toContainText('Outlined');
});
