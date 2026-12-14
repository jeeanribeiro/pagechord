import type { AutoRunRule } from './types';

/**
 * Host-pattern matching for auto-run rules.
 *
 * Patterns are plain hosts ("example.com") or wildcard hosts
 * ("*.example.com"). Following Chrome match-pattern semantics,
 * "*.example.com" matches example.com itself as well as any subdomain.
 */

/**
 * Normalizes free-form user input into a host pattern.
 * Accepts bare hosts, wildcard hosts, and full URLs. Returns null for
 * input that cannot become a valid pattern.
 */
export function normalizeHostPattern(input: string): string | null {
  let value = input.trim().toLowerCase();
  if (value.length === 0) return null;

  // Full URL? Take its host.
  if (/^[a-z][a-z0-9+.-]*:\/\//.test(value)) {
    try {
      value = new URL(value).hostname;
    } catch {
      return null;
    }
  }

  // Strip path/port leftovers.
  value = value.replace(/[/?#].*$/, '').replace(/:\d+$/, '');

  const wildcard = value.startsWith('*.');
  const host = wildcard ? value.slice(2) : value;
  if (host.length === 0) return null;
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/.test(host)) {
    return null;
  }
  return wildcard ? `*.${host}` : host;
}

/** True when `host` matches the rule `pattern`. */
export function matchesHost(pattern: string, host: string): boolean {
  const p = pattern.toLowerCase();
  const h = host.toLowerCase();
  if (p.startsWith('*.')) {
    const base = p.slice(2);
    return h === base || h.endsWith(`.${base}`);
  }
  return h === p;
}

/** Converts a host pattern to the Chrome origin match pattern used for permission requests. */
export function toOriginPattern(pattern: string): string {
  if (pattern.startsWith('*.')) return `*://${pattern}/*`;
  return `*://${pattern}/*`;
}

/** All enabled rules whose pattern matches `host`. */
export function findMatchingRules(rules: AutoRunRule[], host: string): AutoRunRule[] {
  return rules.filter((r) => r.enabled && matchesHost(r.pattern, host));
}

/** Extracts a hostname from a URL, or null for non-http(s) URLs. */
export function hostFromUrl(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.hostname;
  } catch {
    return null;
  }
}

/** Never treat temporary activeTab access as consent to run automatically. */
export async function hasSiteAccess(host: string) {
  return chrome.permissions.contains({ origins: [toOriginPattern(host)] });
}
