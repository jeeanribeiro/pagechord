/**
 * Minimal chrome.storage fake for unit tests, faithful to the quotas that
 * matter: sync enforces QUOTA_BYTES_PER_ITEM (8192) and QUOTA_BYTES (102400),
 * where an item's size is key length + JSON string length in UTF-8 bytes.
 */

type Listener = (changes: Record<string, unknown>, areaName: string) => void;

function utf8Size(value: string): number {
  return new TextEncoder().encode(value).length;
}

export class FakeStorageArea {
  data = new Map<string, string>();

  constructor(
    private readonly areaName: string,
    private readonly listeners: Set<Listener>,
    readonly QUOTA_BYTES: number,
    readonly QUOTA_BYTES_PER_ITEM: number | undefined,
  ) {}

  private itemSize(key: string, json: string): number {
    return utf8Size(key) + utf8Size(json);
  }

  private totalSize(): number {
    let total = 0;
    for (const [key, json] of this.data) total += this.itemSize(key, json);
    return total;
  }

  async get(
    keys: string | string[] | Record<string, unknown> | null,
  ): Promise<Record<string, unknown>> {
    const out: Record<string, unknown> = {};
    if (keys === null) {
      for (const [key, json] of this.data) out[key] = JSON.parse(json);
      return out;
    }
    const list = typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys);
    for (const key of list) {
      const json = this.data.get(key);
      if (json !== undefined) out[key] = JSON.parse(json);
    }
    return out;
  }

  async set(items: Record<string, unknown>): Promise<void> {
    const staged = new Map(this.data);
    for (const [key, value] of Object.entries(items)) {
      const json = JSON.stringify(value);
      if (
        this.QUOTA_BYTES_PER_ITEM !== undefined &&
        this.itemSize(key, json) > this.QUOTA_BYTES_PER_ITEM
      ) {
        throw new Error(`QUOTA_BYTES_PER_ITEM quota exceeded for item "${key}"`);
      }
      staged.set(key, json);
    }
    let total = 0;
    for (const [key, json] of staged) total += this.itemSize(key, json);
    if (total > this.QUOTA_BYTES) {
      throw new Error('QUOTA_BYTES quota exceeded');
    }
    this.data = staged;
    this.emit(Object.keys(items));
  }

  async remove(keys: string | string[]): Promise<void> {
    const list = typeof keys === 'string' ? [keys] : keys;
    for (const key of list) this.data.delete(key);
    this.emit(list);
  }

  async clear(): Promise<void> {
    const keys = [...this.data.keys()];
    this.data.clear();
    this.emit(keys);
  }

  async getBytesInUse(keys: string | string[] | null): Promise<number> {
    if (keys === null) return this.totalSize();
    const list = typeof keys === 'string' ? [keys] : keys;
    let total = 0;
    for (const key of list) {
      const json = this.data.get(key);
      if (json !== undefined) total += this.itemSize(key, json);
    }
    return total;
  }

  private emit(keys: string[]): void {
    const changes: Record<string, unknown> = {};
    for (const key of keys) changes[key] = {};
    for (const listener of this.listeners) listener(changes, this.areaName);
  }
}

export interface FakeChrome {
  sync: FakeStorageArea;
  local: FakeStorageArea;
}

/** Installs the fake on globalThis.chrome and returns handles to the areas. */
export function installFakeChrome(): FakeChrome {
  const listeners = new Set<Listener>();
  const sync = new FakeStorageArea('sync', listeners, 102400, 8192);
  const local = new FakeStorageArea('local', listeners, 10485760, undefined);

  const chromeLike = {
    storage: {
      sync: Object.assign(sync, { QUOTA_BYTES: 102400, QUOTA_BYTES_PER_ITEM: 8192 }),
      local,
      onChanged: {
        addListener: (fn: Listener) => listeners.add(fn),
        removeListener: (fn: Listener) => listeners.delete(fn),
      },
    },
  };

  (globalThis as Record<string, unknown>)['chrome'] = chromeLike;
  return { sync, local };
}
