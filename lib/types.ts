/** Execution world for a bookmarklet. */
export type World = 'MAIN' | 'ISOLATED';

/** A stored bookmarklet with all of its metadata. */
export interface Bookmarklet {
  id: string;
  name: string;
  /** Emoji used as the script's icon in lists and menus. */
  icon: string;
  tags: string[];
  notes: string;
  /** Raw JavaScript source (not `javascript:`-encoded). */
  code: string;
  /** Which world to execute in. MAIN sees the page's own JS globals. */
  world: World;
  pinned: boolean;
  /** Keyboard command slot (1-4) this script is bound to, or null. */
  slot: number | null;
  createdAt: number;
  updatedAt: number;
  runCount: number;
  lastRunAt: number | null;
}

/** An opt-in auto-run rule: run a script when a page on a matching host loads. */
export interface AutoRunRule {
  id: string;
  scriptId: string;
  /** Host pattern, e.g. "example.com" or "*.example.com". */
  pattern: string;
  enabled: boolean;
}

export interface Settings {
  /** Global kill-switch for auto-run rules. */
  autoRun: boolean;
  /** Format code with Prettier when saving in the manager. */
  formatOnSave: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  autoRun: false,
  formatOnSave: true,
};

/** Versioned JSON export bundle. */
export interface ExportBundle {
  version: 1;
  exportedAt: string;
  scripts: Bookmarklet[];
  rules: AutoRunRule[];
}

/** A console line captured during a test run. */
export interface CapturedLog {
  level: 'log' | 'info' | 'warn' | 'error';
  text: string;
}

/** Result of executing a bookmarklet on a tab. */
export interface RunOutcome {
  ok: boolean;
  /** Which injection mechanism ended up being used. */
  via: 'userScripts' | 'scripting' | null;
  error?: string;
  /** True when the page CSP blocked eval and no CSP-proof path was available. */
  cspBlocked?: boolean;
  logs?: CapturedLog[];
  result?: string | null;
}

/** Creates a new Bookmarklet with sensible defaults. */
export function createBookmarklet(partial: Partial<Bookmarklet> & { id: string }): Bookmarklet {
  const now = Date.now();
  return {
    name: 'Untitled',
    icon: '\u{1F4D1}',
    tags: [],
    notes: '',
    code: '',
    world: 'MAIN',
    pinned: false,
    slot: null,
    createdAt: now,
    updatedAt: now,
    runCount: 0,
    lastRunAt: null,
    ...partial,
  };
}
