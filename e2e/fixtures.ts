import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, test as base, type BrowserContext } from '@playwright/test';

/**
 * Loads the unpacked e2e build (pnpm build:e2e) into a persistent Chromium
 * context. The `chromium` channel supports extensions in the new headless
 * mode, so this runs headless locally and in CI.
 */

const extensionPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../.output/chrome-mv3-e2e',
);

interface ExtensionFixtures {
  context: BrowserContext;
  extensionId: string;
}

export const test = base.extend<ExtensionFixtures>({
  // eslint-disable-next-line no-empty-pattern
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
    });
    await use(context);
    await context.close();
  },
  extensionId: async ({ context }, use) => {
    let [worker] = context.serviceWorkers();
    if (!worker) worker = await context.waitForEvent('serviceworker');
    await use(new URL(worker.url()).host);
  },
});

export const expect = test.expect;
