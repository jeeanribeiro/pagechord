import { beforeEach, describe, expect, it } from 'vitest';
import {
  deleteScript,
  getScript,
  getSettings,
  getSyncUsage,
  listScripts,
  newId,
  saveScript,
  SYNC_ITEM_BUDGET,
} from '../lib/storage';
import { createBookmarklet } from '../lib/types';
import { installFakeChrome, type FakeChrome } from './fake-chrome';

let fake: FakeChrome;

beforeEach(() => {
  fake = installFakeChrome();
});

function script(overrides: Partial<Parameters<typeof createBookmarklet>[0]> = {}) {
  return createBookmarklet({ id: newId(), name: 'Test', code: 'console.log(1)', ...overrides });
}

describe('saveScript / listScripts', () => {
  it('stores small scripts inline in sync', async () => {
    const s = script({ name: 'Small' });
    await saveScript(s);

    expect(fake.sync.data.has(`script:${s.id}`)).toBe(true);
    expect(fake.local.data.size).toBe(0);

    const listed = await listScripts();
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ name: 'Small', code: 'console.log(1)' });
  });

  it('overflows large script bodies to local storage', async () => {
    const bigCode = `// big\n${'x'.repeat(SYNC_ITEM_BUDGET * 2)}`;
    const s = script({ name: 'Big', code: bigCode });
    await saveScript(s);

    expect(fake.sync.data.has(`script:${s.id}`)).toBe(true);
    expect(fake.local.data.has(`code:${s.id}`)).toBe(true);
    // The sync record must not contain the body.
    expect(fake.sync.data.get(`script:${s.id}`)).not.toContain('xxxx');

    const loaded = await getScript(s.id);
    expect(loaded?.code).toBe(bigCode);
  });

  it('moves the body back inline when a big script is edited down', async () => {
    const s = script({ code: 'y'.repeat(SYNC_ITEM_BUDGET * 2) });
    await saveScript(s);
    expect(fake.local.data.has(`code:${s.id}`)).toBe(true);

    await saveScript({ ...s, code: 'small()', updatedAt: Date.now() + 1 });
    expect(fake.local.data.has(`code:${s.id}`)).toBe(false);
    expect((await getScript(s.id))?.code).toBe('small()');
  });

  it('falls back to local storage when the sync total quota is exhausted', async () => {
    // Fill sync close to its 100 KB quota (16 x ~6.4 KB = ~102 KB budget used).
    const filler = 'f'.repeat(6350);
    for (let i = 0; i < 16; i++) {
      await fake.sync.set({ [`filler:${i}`]: filler });
    }

    const s = script({ name: 'Overflow', code: 'z'.repeat(4000) });
    await saveScript(s);

    expect(fake.sync.data.has(`script:${s.id}`)).toBe(false);
    expect(fake.local.data.has(`script:${s.id}`)).toBe(true);
    expect((await getScript(s.id))?.code).toBe('z'.repeat(4000));
  });

  it('prefers the newer record when a script exists in both areas', async () => {
    const s = script({ name: 'Old name' });
    await saveScript(s);
    // Simulate a stale sync copy left behind after a local fallback.
    await fake.local.set({
      [`script:${s.id}`]: { ...s, name: 'New name', updatedAt: s.updatedAt + 1000 },
    });

    const loaded = await getScript(s.id);
    expect(loaded?.name).toBe('New name');
  });
});

describe('deleteScript', () => {
  it('removes the record and any overflowed body', async () => {
    const s = script({ code: 'q'.repeat(SYNC_ITEM_BUDGET * 2) });
    await saveScript(s);
    await deleteScript(s.id);

    expect(await listScripts()).toHaveLength(0);
    expect(fake.sync.data.size).toBe(0);
    expect(fake.local.data.size).toBe(0);
  });
});

describe('settings and usage', () => {
  it('returns defaults when nothing is stored', async () => {
    const settings = await getSettings();
    expect(settings.autoRun).toBe(false);
    expect(settings.formatOnSave).toBe(true);
  });

  it('reports sync usage against the quota', async () => {
    await saveScript(script());
    const usage = await getSyncUsage();
    expect(usage.bytesInUse).toBeGreaterThan(0);
    expect(usage.quota).toBe(102400);
  });
});

describe('newId', () => {
  it('produces unique 12-character ids', () => {
    const ids = new Set(Array.from({ length: 500 }, () => newId()));
    expect(ids.size).toBe(500);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]{12}$/);
  });
});
