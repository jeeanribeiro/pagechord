/**
 * Captures the README and Chrome Web Store screenshots from the real,
 * packed extension running in Playwright's Chromium — nothing is mocked.
 *
 * Usage: pnpm build:e2e && node scripts/capture.mjs
 *
 * Outputs:
 *   docs/assets/hero.png        README hero (palette on a branded backdrop, 2x)
 *   docs/assets/manager.png     README manager shot (2x)
 *   docs/assets/settings.png    README settings shot (2x)
 *   docs/store/screenshot-1-palette.png   1280x800 store screenshot
 *   docs/store/screenshot-2-manager.png   1280x800 store screenshot
 *   docs/store/screenshot-3-settings.png  1280x800 store screenshot
 *   docs/store/promo-tile.png             440x280 small promo tile
 */
import { existsSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const extensionPath = path.join(root, '.output/chrome-mv3-e2e');
const port = 43172;

if (!existsSync(path.join(extensionPath, 'manifest.json'))) {
  console.error('No e2e build found. Run `pnpm build:e2e` first.');
  process.exit(1);
}

await mkdir(path.join(root, 'docs/assets'), { recursive: true });
await mkdir(path.join(root, 'docs/store'), { recursive: true });

// ---------------------------------------------------------------- test server
const server = http
  .createServer(async (req, res) => {
    const file = req.url === '/' ? '/plain.html' : (req.url ?? '/');
    try {
      const data = await readFile(path.join(root, 'e2e/pages', file));
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(data);
    } catch {
      res.writeHead(404);
      res.end('not found');
    }
  })
  .listen(port);

// ------------------------------------------------------------------- helpers
/** Launches a fresh profile with the unpacked extension loaded. */
async function launch(deviceScaleFactor) {
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    deviceScaleFactor,
    viewport: { width: 1280, height: 800 },
    args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
  });
  let [worker] = context.serviceWorkers();
  if (!worker) worker = await context.waitForEvent('serviceworker');
  return { context, extensionId: new URL(worker.url()).host };
}

/** The popup palette, at its natural popup size, with the first item selected. */
async function shootPalette(context, extensionId) {
  const popup = await context.newPage();
  await popup.setViewportSize({ width: 400, height: 584 });
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await popup.getByTestId('palette-item').first().waitFor();
  await popup.waitForTimeout(250); // fonts + emoji settle
  const buffer = await popup.screenshot();
  await popup.close();
  return buffer;
}

/** The manager with a gallery script open and a real test-run captured. */
async function shootManager(context, extensionId, file) {
  const target = context.pages()[0] ?? (await context.newPage());
  await target.goto(`http://localhost:${port}/plain.html`);

  const manager = await context.newPage();
  await manager.goto(`chrome-extension://${extensionId}/manager.html`);
  await manager.getByTestId('script-item').filter({ hasText: 'Outline all links' }).click();
  await manager.locator('.cm-editor').waitFor();
  await manager.getByTestId('test-run').click();
  await manager.getByTestId('run-output').getByText('ran via').waitFor({ timeout: 10_000 });
  await manager.waitForTimeout(250);
  await manager.screenshot({ path: path.join(root, file) });
  return manager;
}

/** The settings view with the CSP engine and storage cards. */
async function shootSettings(manager, file) {
  await manager.getByTestId('nav-settings').click();
  await manager.getByText('Sync storage').waitFor();
  await manager.waitForTimeout(250);
  await manager.screenshot({ path: path.join(root, file) });
}

/**
 * Renders a real screenshot onto a 1280x800 branded backdrop with a caption,
 * for the hero image and the store's first screenshot.
 */
async function compose(context, paletteBuffer, caption, sub, file) {
  const page = await context.newPage();
  await page.setViewportSize({ width: 1280, height: 800 });
  const dataUri = `data:image/png;base64,${paletteBuffer.toString('base64')}`;
  await page.setContent(`<!doctype html>
<html><head><style>
  * { margin: 0; box-sizing: border-box; }
  body {
    width: 1280px; height: 800px; overflow: hidden;
    display: flex; align-items: center; gap: 72px; padding: 0 96px;
    background:
      radial-gradient(52rem 30rem at 110% -10%, rgba(217, 70, 239, 0.28), transparent 60%),
      radial-gradient(46rem 30rem at -10% 110%, rgba(139, 92, 246, 0.30), transparent 60%),
      #0b0d13;
    font-family: system-ui, 'Segoe UI', sans-serif; color: #e8eaf2;
  }
  .copy { flex: 1; }
  .logo {
    display: inline-flex; width: 56px; height: 56px; border-radius: 14px;
    align-items: center; justify-content: center; font-size: 34px; font-weight: 700;
    color: #fff; background: linear-gradient(135deg, #8b5cf6, #d946ef); margin-bottom: 28px;
  }
  h1 { font-size: 44px; line-height: 1.15; letter-spacing: -0.02em; font-weight: 700; }
  h1 em { font-style: normal; background: linear-gradient(90deg, #8b5cf6, #d946ef);
          -webkit-background-clip: text; background-clip: text; color: transparent; }
  p  { margin-top: 18px; font-size: 19px; line-height: 1.55; color: #aeb5c9; max-width: 30rem; }
  .shot img {
    display: block; width: 400px; border-radius: 14px;
    box-shadow: 0 0 0 1px rgba(139, 146, 171, 0.25), 0 40px 90px rgba(0, 0, 0, 0.65);
  }
</style></head>
<body>
  <div class="copy">
    <span class="logo">+</span>
    <h1>${caption}</h1>
    <p>${sub}</p>
  </div>
  <div class="shot"><img src="${dataUri}" alt=""></div>
</body></html>`);
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(root, file) });
  await page.close();
}

/** The 440x280 small promo tile, generated from the brand SVG. */
async function promoTile(context, file) {
  const page = await context.newPage();
  await page.setViewportSize({ width: 440, height: 280 });
  await page.setContent(`<!doctype html>
<html><head><style>
  * { margin: 0; }
  body {
    width: 440px; height: 280px; display: flex; flex-direction: column;
    align-items: center; justify-content: center; gap: 16px;
    background:
      radial-gradient(20rem 12rem at 110% -10%, rgba(217, 70, 239, 0.35), transparent 60%),
      radial-gradient(18rem 12rem at -10% 110%, rgba(139, 92, 246, 0.35), transparent 60%),
      #0b0d13;
    font-family: system-ui, 'Segoe UI', sans-serif; color: #e8eaf2;
  }
  .logo {
    width: 72px; height: 72px; border-radius: 18px; display: flex;
    align-items: center; justify-content: center; font-size: 44px; font-weight: 700;
    color: #fff; background: linear-gradient(135deg, #8b5cf6, #d946ef);
  }
  h1 { font-size: 28px; font-weight: 700; letter-spacing: -0.01em; }
  h1 span { background: linear-gradient(90deg, #8b5cf6, #d946ef);
            -webkit-background-clip: text; background-clip: text; color: transparent; }
  p { font-size: 13px; color: #8b93ab; }
</style></head>
<body>
  <div class="logo">+</div>
  <h1>Bookmarklet<span>+</span></h1>
  <p>Superpowers for your bookmarklets</p>
</body></html>`);
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(root, file) });
  await page.close();
}

// ---------------------------------------------------------------- 2x README pass
{
  const { context, extensionId } = await launch(2);
  const palette = await shootPalette(context, extensionId);
  await compose(
    context,
    palette,
    'Give bookmarklets <em>superpowers</em>',
    'Organize, edit, and run your bookmarklets from a keyboard-first palette — even on pages whose CSP blocks javascript: URLs.',
    'docs/assets/hero.png',
  );
  const manager = await shootManager(context, extensionId, 'docs/assets/manager.png');
  await shootSettings(manager, 'docs/assets/settings.png');
  await context.close();
  console.log('wrote docs/assets/{hero,manager,settings}.png');
}

// ---------------------------------------------------------------- 1x store pass
{
  const { context, extensionId } = await launch(1);
  const palette = await shootPalette(context, extensionId);
  await compose(
    context,
    palette,
    'All your bookmarklets, <em>one keystroke away</em>',
    'Fuzzy search, pinned favorites, keyboard shortcuts. Enter runs the script on the current tab.',
    'docs/store/screenshot-1-palette.png',
  );
  const manager = await shootManager(context, extensionId, 'docs/store/screenshot-2-manager.png');
  await shootSettings(manager, 'docs/store/screenshot-3-settings.png');
  await promoTile(context, 'docs/store/promo-tile.png');
  await context.close();
  console.log(
    'wrote docs/store/{screenshot-1-palette,screenshot-2-manager,screenshot-3-settings,promo-tile}.png',
  );
}

server.close();
