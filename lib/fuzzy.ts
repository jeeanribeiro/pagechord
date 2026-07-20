/**
 * Small dependency-free fuzzy matcher for the command palette.
 *
 * Case-insensitive subsequence matching with a score that favors
 * prefix matches, word-boundary hits, and consecutive runs.
 */

export interface FuzzyResult {
  score: number;
  /** Indices in the target string that matched, for highlighting. */
  indices: number[];
}

const BOUNDARY = /[\s\-_/.:]/;

function isWordStart(target: string, index: number): boolean {
  if (index === 0) return true;
  const prev = target[index - 1] ?? '';
  const cur = target[index] ?? '';
  if (BOUNDARY.test(prev)) return true;
  // camelCase boundary
  return prev === prev.toLowerCase() && cur === cur.toUpperCase() && /[a-z]/i.test(cur);
}

function matchSubsequence(
  q: string,
  t: string,
  target: string,
  preferWordStarts: boolean,
): FuzzyResult | null {
  const indices: number[] = [];
  let score = 0;
  let ti = 0;
  let lastMatch = -2;

  for (let qi = 0; qi < q.length; qi++) {
    const ch = q[qi];
    let found = -1;
    let foundBonus = -1;
    for (let i = ti; i < t.length; i++) {
      if (t[i] !== ch) continue;
      if (found === -1) found = i;
      if (!preferWordStarts) break;
      // Prefer a word-start occurrence within a short lookahead window.
      if (isWordStart(target, i)) {
        foundBonus = i;
        break;
      }
      // Do not scan unboundedly for a nicer occurrence.
      if (i - found > 12) break;
    }
    const pos = foundBonus !== -1 ? foundBonus : found;
    if (pos === -1) return null;

    score += 1;
    if (pos === lastMatch + 1) score += 3; // consecutive run
    if (isWordStart(target, pos)) score += 4; // word boundary
    if (pos === qi) score += 2; // aligned with prefix
    score -= Math.min(pos - ti, 6) * 0.25; // gap penalty

    indices.push(pos);
    lastMatch = pos;
    ti = pos + 1;
  }

  // Shorter targets are better when scores tie.
  score += Math.max(0, 4 - target.length / 16);
  return { score, indices };
}

/**
 * Matches `query` as a subsequence of `target`.
 * Returns null when the query does not match at all.
 */
export function fuzzyMatch(query: string, target: string): FuzzyResult | null {
  const q = query.trim().toLowerCase();
  if (q.length === 0) return { score: 0, indices: [] };
  const t = target.toLowerCase();
  if (q.length > t.length) return null;

  // The word-start preference is greedy: jumping ahead to a "nicer"
  // occurrence can consume characters the rest of the query still needs
  // (e.g. "csv" vs "Table to CSV convert" jumps from the "s" in "csv" to the
  // "s" of a later word and then finds no "v"). Leftmost matching is
  // complete - if any subsequence embedding exists it finds one - so use it
  // as a fallback before declaring a miss.
  return matchSubsequence(q, t, target, true) ?? matchSubsequence(q, t, target, false);
}

export interface RankedItem<T> {
  item: T;
  score: number;
  indices: number[];
}

/**
 * Filters and ranks `items` by fuzzy-matching `query` against `key(item)`.
 * With an empty query every item is kept in original order.
 */
export function fuzzyFilter<T>(
  items: T[],
  query: string,
  key: (item: T) => string,
): RankedItem<T>[] {
  const ranked: RankedItem<T>[] = [];
  for (const item of items) {
    const res = fuzzyMatch(query, key(item));
    if (res) ranked.push({ item, score: res.score, indices: res.indices });
  }
  if (query.trim().length > 0) {
    ranked.sort((a, b) => b.score - a.score);
  }
  return ranked;
}
