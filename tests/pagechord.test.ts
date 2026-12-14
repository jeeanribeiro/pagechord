import { hasSiteAccess } from '../lib/rules';
import { it, expect, beforeEach } from 'vitest';
import { installFakeChrome } from './fake-chrome';
import { buildCaptureSource } from '../lib/exec';
import { parseImport, serializeExport } from '../lib/importer';
import { rank, tableText, blank, migrate, data, recipeCode, unavailable } from '../lib/actions';
import { saveScript, listScripts } from '../lib/storage';
import { createBookmarklet } from '../lib/types';
beforeEach(() => {
  installFakeChrome();
});
it('rejects missing script bodies and never overwrites them', async () => {
  const f = installFakeChrome();
  const b = blank();
  b.code = 'x'.repeat(12000);
  await saveScript(b);
  f.local.data.clear();
  const s = (await listScripts())[0]!;
  expect(s.missing).toBe(true);
  expect(unavailable(s)).toMatch(/unavailable/);
  await expect(saveScript(s)).rejects.toThrow();
});
it('backs up legacy data only once, including unsynced script bodies', async () => {
  const f = installFakeChrome();
  const b = blank();
  b.code = 'y'.repeat(8800);
  await saveScript(b);
  await migrate();
  const old = f.local.data.get('backupV1');
  expect(JSON.stringify(old)).toContain(b.code);
  await saveScript({ ...b, code: 'new' });
  await migrate();
  expect(f.local.data.get('backupV1')).toEqual(old);
});
it('round-trips a visual recipe and retains version 1 import', () => {
  const b = blank({ op: 'hide', selector: 'main p', value: '', host: 'example.org' });
  const bundle = serializeExport([b], []);
  expect(JSON.parse(bundle).version).toBe(2);
  expect(parseImport(bundle).scripts[0]?.recipe).toEqual(b.recipe);
  expect(parseImport('{"version":1,"scripts":[{"code":"0","name":"test"}]}').scripts[0]?.name).toBe(
    'test',
  );
  expect(() => new Function(recipeCode(b.recipe!))).not.toThrow();
});
it('captures async results, logs and failure states', async () => {
  const task = (src: string) => new Function('return ' + buildCaptureSource(src))();
  expect(await task('console.log("before");Promise.resolve("done");')).toEqual({
    text: 'done',
    logs: ['log  before'],
  });
  expect(await task('Promise.reject(new Error("late"));')).toMatchObject({ error: 'Error: late' });
});
it('escapes CSV, tabular text, and formula prefixes', () => {
  expect(tableText([['=A1', 'a"b']], 'csv')).toEqual('"\'=A1","a""b"');
  expect(tableText([['x\ny', 'z']], 'tsv')).toBe('x y\tz');
});
it('ranks 1000 actions within 50 ms after warmup', () => {
  const list = Array.from({ length: 1000 }, (_, i) =>
    createBookmarklet({ id: String(i), name: 'Export ' + i, tags: ['data', 'table'] }),
  );
  rank(list, 'exp');
  const start = performance.now();
  expect(rank(list, 'exp')).toHaveLength(1000);
  const ms = performance.now() - start;
  console.log('1000 actions', ms.toFixed(2), 'ms');
  expect(ms).toBeLessThan(50);
});
it('provides seven complete groups and 42 stable keys', () => {
  expect(new Set(data.map((e) => e.key)).size).toBe(42);
  expect(new Set(data.map((e) => e.category)).size).toBe(7);
});

it('checks the permission for each automated visit, including after revocation', async () => {
  let allowed = false;
  const asked: string[] = [];
  Object.assign(chrome, {
    permissions: {
      contains: async ({ origins }: { origins: string[] }) => {
        asked.push(...origins);
        return allowed;
      },
    },
  });
  expect(await hasSiteAccess('example.com')).toBe(false);
  allowed = true;
  expect(await hasSiteAccess('example.com')).toBe(true);
  allowed = false;
  expect(await hasSiteAccess('example.com')).toBe(false);
  expect(asked).toEqual(Array(3).fill('*://example.com/*'));
});
it('rejects duplicate import ids before any change can be made', () => {
  const b = blank();
  expect(() => parseImport(serializeExport([b, b], []))).toThrow(/duplicate/);
});
it('preserves 1.0.1 rules, favorite state, keyboard assignments, settings and code', async () => {
  const orig = createBookmarklet({
    id: 'legacyscript',
    name: 'Saved',
    slot: 2,
    pinned: true,
    code: 'return document.title',
  });
  const rules = [{ id: 'oldrule', pattern: 'example.com', enabled: true, scriptId: orig.id }];
  const settings = { formatOnSave: false, autoRun: true };
  await chrome.storage.sync.set({ 'script:legacyscript': orig, rules, settings, seeded: true });
  await migrate();
  const old = (await chrome.storage.local.get('backupV1')).backupV1;
  expect(old).toMatchObject({ version: 1, scripts: [orig], rules, settings });
  expect((await chrome.storage.sync.get(null))['script:legacyscript']).toEqual(orig);
});
