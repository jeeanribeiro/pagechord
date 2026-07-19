/**
 * Generates the extension iconography from an inline SVG using Playwright's
 * bundled Chromium, so every PNG in public/icon/ is reproducible from source.
 *
 * Usage: node scripts/gen-icon.mjs
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const svg = (size) => `<!doctype html>
<html><head><style>html,body{margin:0;padding:0;background:transparent}</style></head>
<body>
<svg width="${size}" height="${size}" viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#8b5cf6"/>
      <stop offset="1" stop-color="#d946ef"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="104" fill="url(#g)"/>
  <path d="M160 88h192a20 20 0 0 1 20 20v316l-116-66-116 66V108a20 20 0 0 1 20-20z"
        fill="#ffffff" fill-opacity="0.96"/>
  <path d="M281 136l-83 122h56l-28 96 96-136h-60l19-82z" fill="url(#g)"/>
</svg>
</body></html>`;

const targets = [
  { size: 16, out: 'public/icon/16.png' },
  { size: 32, out: 'public/icon/32.png' },
  { size: 48, out: 'public/icon/48.png' },
  { size: 128, out: 'public/icon/128.png' },
  { size: 512, out: 'docs/store/icon-512.png' },
];

const browser = await chromium.launch();
try {
  for (const { size, out } of targets) {
    const page = await browser.newPage({
      viewport: { width: size, height: size },
      deviceScaleFactor: 1,
    });
    await page.setContent(svg(size));
    const buffer = await page.screenshot({ omitBackground: true });
    const file = path.join(root, out);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, buffer);
    console.log(`wrote ${out} (${size}x${size})`);
    await page.close();
  }
} finally {
  await browser.close();
}
