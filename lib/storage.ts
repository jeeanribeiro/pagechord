import type { AutoRunRule, Bookmarklet, Settings } from './types';
import { DEFAULT_SETTINGS } from './types';

/**
 * Storage layer: metadata lives in `chrome.storage.sync` so scripts follow
 * the user across devices; script bodies that don't fit sync quotas overflow
 * transparently into `chrome.storage.local`.
 *
 * Layout:
 * - sync `script:<id>`  -> ScriptRecord (code inline when it fits)
 * - local `code:<id>`   -> string (overflowed body for a synced record)
 * - local `script:<id>` -> ScriptRecord (whole record when sync is full)
 * - sync `rules`        -> AutoRunRule[]
 * - sync `settings`     -> Settings
 * - sync `seeded`       -> legacy v1 installation flag
 */

export const SCRIPT_PREFIX = 'script:';
export const CODE_PREFIX = 'code:';

/**
 * chrome.storage.sync allows 8192 bytes per item (key + JSON value).
 * Keep headroom for quoting/escaping overhead.
 */
export const SYNC_ITEM_BUDGET = 7000;

type ScriptRecord = Omit<Bookmarklet, 'code'> & {
  code?: string;
  /** True when the body lives in local storage under `code:<id>`. */
  codeInLocal?: boolean;
};

function sync(): chrome.storage.SyncStorageArea {
  return chrome.storage.sync;
}

function local(): chrome.storage.LocalStorageArea {
  return chrome.storage.local;
}

export function newId(): string {
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(36).padStart(2, '0'))
    .join('')
    .slice(0, 12);
}

function utf8Size(value: string): number {
  return new TextEncoder().encode(value).length;
}

/** Size accounting mirrors Chrome: key length + JSON.stringify(value) length. */
export function syncItemSize(key: string, value: unknown): number {
  return utf8Size(key) + utf8Size(JSON.stringify(value));
}

function toBookmarklet(record: ScriptRecord, code: string): Bookmarklet {
  const { codeInLocal: _codeInLocal, code: _inline, ...meta } = record;
  return { ...meta, code };
}

async function readArea(area: chrome.storage.StorageArea): Promise<Record<string, unknown>> {
  return (await area.get(null)) as Record<string, unknown>;
}

/** Lists every stored script, resolving overflowed bodies. */
export async function listScripts(): Promise<Bookmarklet[]> {
  const [syncItems, localItems] = await Promise.all([readArea(sync()), readArea(local())]);
  const byId = new Map<string, Bookmarklet>();

  const add = (record: ScriptRecord, localOnly = false) => {
    let code = record.code ?? '';
    if (record.codeInLocal) {
      const overflow = localItems[`${CODE_PREFIX}${record.id}`];
      code = typeof overflow === 'string' ? overflow : '';
    }
    const existing = byId.get(record.id);
    if (!existing || record.updatedAt >= existing.updatedAt) {
      byId.set(record.id, {
        ...toBookmarklet(record, code),
        deviceOnly: localOnly || !!record.codeInLocal,
        missing: !!record.codeInLocal && typeof localItems[CODE_PREFIX + record.id] !== 'string',
      });
    }
  };

  for (const [key, value] of Object.entries(syncItems)) {
    if (key.startsWith(SCRIPT_PREFIX)) add(value as ScriptRecord);
  }
  for (const [key, value] of Object.entries(localItems)) {
    if (key.startsWith(SCRIPT_PREFIX)) add(value as ScriptRecord, true);
  }

  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export async function getScript(id: string): Promise<Bookmarklet | null> {
  const scripts = await listScripts();
  return scripts.find((s) => s.id === id) ?? null;
}

/**
 * Saves a script, choosing the best storage layout:
 * 1. record with inline code in sync (small scripts),
 * 2. record in sync + body in local (big scripts),
 * 3. whole record in local (sync quota exhausted).
 */
export async function saveScript(script: Bookmarklet): Promise<void> {
  const key = `${SCRIPT_PREFIX}${script.id}`;
  const codeKey = `${CODE_PREFIX}${script.id}`;
  if (script.missing) throw Error('Source unavailable on this device.');
  const { missing: _missing, deviceOnly: _deviceOnly, ...inline } = script;

  if (syncItemSize(key, inline) <= SYNC_ITEM_BUDGET) {
    try {
      await sync().set({ [key]: inline });
      await local().remove([key, codeKey]);
      return;
    } catch {
      // Sync total quota exhausted; fall through to local.
    }
  } else {
    const { code, ...meta } = inline;
    const pointer: ScriptRecord = { ...meta, codeInLocal: true };
    try {
      await local().set({ [codeKey]: code ?? '' });
      await sync().set({ [key]: pointer });
      await local().remove([key]);
      return;
    } catch {
      // Sync total quota exhausted; fall through to local.
    }
  }

  await local().set({ [key]: inline });
  await local().remove([codeKey]);
  try {
    await sync().remove([key]);
  } catch {
    // Best effort; a stale sync record is superseded by updatedAt.
  }
}

export async function deleteScript(id: string): Promise<void> {
  const key = `${SCRIPT_PREFIX}${id}`;
  const codeKey = `${CODE_PREFIX}${id}`;
  await Promise.all([sync().remove([key]), local().remove([key, codeKey])]);
}

export async function getRules(): Promise<AutoRunRule[]> {
  const items = await sync().get('rules');
  const rules = items['rules'];
  return Array.isArray(rules) ? (rules as AutoRunRule[]) : [];
}

export async function saveRules(rules: AutoRunRule[]): Promise<void> {
  await sync().set({ rules });
}

export async function getSettings(): Promise<Settings> {
  const items = await sync().get('settings');
  const settings = items['settings'];
  return { ...DEFAULT_SETTINGS, ...(settings as Partial<Settings> | undefined) };
}

export async function saveSettings(settings: Settings): Promise<void> {
  await sync().set({ settings });
}

export async function isSeeded(): Promise<boolean> {
  const items = await sync().get('seeded');
  return items['seeded'] === true;
}

export async function markSeeded(): Promise<void> {
  await sync().set({ seeded: true });
}

export interface SyncUsage {
  bytesInUse: number;
  quota: number;
}

export async function getSyncUsage(): Promise<SyncUsage> {
  const bytesInUse = await sync().getBytesInUse(null);
  return { bytesInUse, quota: chrome.storage.sync.QUOTA_BYTES ?? 102400 };
}

/** Subscribes to any script/rule/setting change; returns an unsubscribe function. */
export function onStorageChanged(callback: () => void): () => void {
  const listener = () => callback();
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}
