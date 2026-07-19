import type { CapturedLog, RunOutcome, World } from './types';

/**
 * Execution engine.
 *
 * Classic bookmarklets die on any page whose Content-Security-Policy has a
 * `script-src` without `unsafe-inline`, because clicking a `javascript:` URL
 * is treated as inline script. This module injects code through extension
 * APIs instead, in order of robustness:
 *
 * 1. `chrome.userScripts.execute()` (Chrome 135+) - injects arbitrary code
 *    strings and is exempt from the page CSP entirely. Requires the user to
 *    flip the "Allow User Scripts" toggle (or Developer Mode before 138).
 * 2. `chrome.scripting.executeScript()` - always available, but arbitrary
 *    strings must go through `eval()` inside the injected function, which the
 *    page CSP can block in the MAIN world (needs `unsafe-eval`).
 */

interface UserScriptsExecuteResult {
  error?: string;
  result?: unknown;
}

interface UserScriptsApi {
  execute(injection: {
    target: { tabId: number };
    js: { code: string }[];
    world?: 'MAIN' | 'USER_SCRIPT';
    injectImmediately?: boolean;
  }): Promise<UserScriptsExecuteResult[]>;
}

/**
 * Returns the userScripts API when it is usable. Property access throws (or
 * the API is undefined) when the user has not enabled the toggle.
 */
export function getUserScriptsApi(): UserScriptsApi | null {
  try {
    const holder = globalThis.chrome as unknown as { userScripts?: UserScriptsApi };
    const api = holder.userScripts;
    if (api && typeof api.execute === 'function') return api;
  } catch {
    // Not enabled by the user.
  }
  return null;
}

interface PageRunResult {
  ok: boolean;
  error: string | null;
  cspBlocked: boolean;
  logs: CapturedLog[];
  result: string | null;
}

/**
 * Serialized into the target page by chrome.scripting.executeScript.
 * Must be fully self-contained: no captured variables, no imports.
 */
function pageRunner(code: string, capture: boolean): PageRunResult {
  const logs: CapturedLog[] = [];
  const levels = ['log', 'info', 'warn', 'error'] as const;
  const original: Partial<Record<(typeof levels)[number], (...args: unknown[]) => void>> = {};
  const format = (value: unknown): string => {
    if (typeof value === 'string') return value;
    try {
      return JSON.stringify(value) ?? String(value);
    } catch {
      return String(value);
    }
  };
  if (capture) {
    for (const level of levels) {
      original[level] = console[level].bind(console);
      console[level] = (...args: unknown[]) => {
        try {
          logs.push({ level, text: args.map(format).join(' ') });
        } catch {
          // Never let logging break the script.
        }
        original[level]?.(...args);
      };
    }
  }
  let error: string | null = null;
  let cspBlocked = false;
  let result: string | null = null;
  try {
    const value = (0, eval)(code);
    if (value !== undefined && value !== null) {
      try {
        result = String(value);
      } catch {
        result = null;
      }
    }
  } catch (e) {
    error = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    if (e instanceof EvalError || /unsafe-eval|Content Security Policy/i.test(error)) {
      cspBlocked = true;
    }
  } finally {
    if (capture) {
      for (const level of levels) {
        const fn = original[level];
        if (fn) console[level] = fn;
      }
    }
  }
  return { ok: error === null, error, cspBlocked, logs, result };
}

/**
 * Builds a source string that runs `code` inline (no eval) while capturing
 * console output, for the userScripts path. The wrapper's completion value is
 * a PageRunResult-shaped object.
 */
export function buildCaptureSource(code: string): string {
  return `(() => {
  const logs = [];
  const levels = ['log', 'info', 'warn', 'error'];
  const original = {};
  const format = (v) => {
    if (typeof v === 'string') return v;
    try { return JSON.stringify(v) ?? String(v); } catch { return String(v); }
  };
  for (const l of levels) {
    original[l] = console[l].bind(console);
    console[l] = (...a) => { try { logs.push({ level: l, text: a.map(format).join(' ') }); } catch {} original[l](...a); };
  }
  let error = null;
  try {
    (function () {
${code}
    })();
  } catch (e) {
    error = e instanceof Error ? e.name + ': ' + e.message : String(e);
  } finally {
    for (const l of levels) console[l] = original[l];
  }
  return { ok: error === null, error, cspBlocked: false, logs, result: null };
})();`;
}

/**
 * Executes bookmarklet source on a tab.
 * Tries the CSP-proof userScripts path first, then falls back to scripting.
 */
export async function executeOnTab(
  tabId: number,
  code: string,
  world: World,
  capture: boolean,
): Promise<RunOutcome> {
  const userScripts = getUserScriptsApi();
  if (userScripts) {
    try {
      const results = await userScripts.execute({
        target: { tabId },
        world: world === 'MAIN' ? 'MAIN' : 'USER_SCRIPT',
        injectImmediately: true,
        js: [{ code: capture ? buildCaptureSource(code) : code }],
      });
      const first = results[0];
      if (capture && first && typeof first.result === 'object' && first.result !== null) {
        const r = first.result as PageRunResult;
        return {
          ok: r.ok,
          via: 'userScripts',
          error: r.error ?? undefined,
          logs: r.logs,
          result: r.result,
        };
      }
      if (first?.error) {
        return { ok: false, via: 'userScripts', error: first.error };
      }
      return { ok: true, via: 'userScripts' };
    } catch {
      // Toggle got flipped mid-session or execute rejected; fall back.
    }
  }

  try {
    const injections = await chrome.scripting.executeScript({
      target: { tabId },
      world: world === 'MAIN' ? 'MAIN' : 'ISOLATED',
      func: pageRunner,
      args: [code, capture],
    });
    const r = injections[0]?.result as PageRunResult | undefined;
    if (!r) {
      return { ok: false, via: 'scripting', error: 'Injection produced no result.' };
    }
    const outcome: RunOutcome = {
      ok: r.ok,
      via: 'scripting',
      error: r.error ?? undefined,
      cspBlocked: r.cspBlocked,
      logs: r.logs,
      result: r.result,
    };
    if (r.cspBlocked) {
      outcome.error =
        'This page’s CSP blocks eval. Enable "Allow User Scripts" for Bookmarklet Plus ' +
        'in chrome://extensions to run scripts on locked-down pages.';
    }
    return outcome;
  } catch (e) {
    return { ok: false, via: null, error: e instanceof Error ? e.message : String(e) };
  }
}
