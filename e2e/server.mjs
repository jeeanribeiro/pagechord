/**
 * Static server for e2e test pages with per-page CSP headers, so the suite
 * can prove execution works where classic bookmarklets are blocked.
 */
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'pages');
const port = 43170;

/** @type {Record<string, string>} */
const cspByPath = {
  // Blocks javascript: URLs (no unsafe-inline) but allows the eval fallback.
  '/csp.html': "script-src 'self' 'unsafe-eval'; object-src 'none'",
  // Blocks javascript: URLs AND eval - only the userScripts path can win here.
  '/strict.html': "script-src 'self'; object-src 'none'",
};

http
  .createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const file = url.pathname === '/' ? '/plain.html' : url.pathname;
    try {
      const data = await readFile(path.join(root, file));
      /** @type {Record<string, string>} */
      const headers = { 'Content-Type': 'text/html; charset=utf-8' };
      const csp = cspByPath[file];
      if (csp) headers['Content-Security-Policy'] = csp;
      res.writeHead(200, headers);
      res.end(data);
    } catch {
      res.writeHead(404);
      res.end('not found');
    }
  })
  .listen(port, () => console.log(`e2e server on http://localhost:${port}`));
