/**
 * Parsing and encoding of classic `javascript:` bookmarklet URLs.
 */

const PREFIX = /^\s*javascript:/i;

/** True when a bookmark URL is a bookmarklet. */
export function isBookmarkletUrl(url: string | undefined | null): url is string {
  return typeof url === 'string' && PREFIX.test(url);
}

/**
 * Extracts the JavaScript source from a `javascript:` URL.
 *
 * Bookmarklets in the wild are stored either raw or percent-encoded, and
 * sometimes only partially encoded (`%20` mixed with raw characters), which
 * makes `decodeURIComponent` throw. In that case the raw body is returned.
 */
export function decodeBookmarklet(url: string): string {
  const body = url.replace(PREFIX, '');
  try {
    return decodeURIComponent(body);
  } catch {
    return body;
  }
}

/** Encodes JavaScript source as a portable `javascript:` URL. */
export function encodeBookmarklet(code: string): string {
  return `javascript:${encodeURIComponent(code.trim())}`;
}

/**
 * Strips common wrappers people put around bookmarklet code so the source
 * shown in the editor is the meaningful part: `void(...)` and a trailing
 * `;undefined` are noise added to suppress navigation.
 */
export function normalizeSource(code: string): string {
  let out = code.trim();
  const voidMatch = /^void\s*\(\s*([\s\S]*)\s*\)\s*;?$/.exec(out);
  if (voidMatch && voidMatch[1] !== undefined) {
    out = voidMatch[1].trim();
  }
  return out;
}

/**
 * Suggests a script name from its source: uses the first line comment if
 * present, otherwise the fallback.
 */
export function suggestName(code: string, fallback = 'Untitled'): string {
  const comment = /^\s*\/\/\s*(.+)$/m.exec(code);
  if (comment && comment[1]) {
    const text = comment[1].trim();
    if (text.length > 0) return text.slice(0, 60);
  }
  return fallback;
}
