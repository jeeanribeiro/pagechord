import { describe, expect, it } from 'vitest';
import { fuzzyFilter, fuzzyMatch } from '../lib/fuzzy';

describe('fuzzyMatch', () => {
  it('matches subsequences case-insensitively', () => {
    expect(fuzzyMatch('otl', 'Outline all links')).not.toBeNull();
    expect(fuzzyMatch('ZAP', 'Zap sticky elements')).not.toBeNull();
  });

  it('returns null when characters are missing', () => {
    expect(fuzzyMatch('xyz', 'Outline all links')).toBeNull();
    expect(fuzzyMatch('outlinez', 'Outline')).toBeNull();
  });

  it('matches everything with an empty query', () => {
    expect(fuzzyMatch('', 'anything')).toEqual({ score: 0, indices: [] });
  });

  it('reports match indices for highlighting', () => {
    const result = fuzzyMatch('out', 'Outline');
    expect(result?.indices).toEqual([0, 1, 2]);
  });

  it('prefers word-boundary and prefix matches', () => {
    const prefix = fuzzyMatch('out', 'Outline all links')!;
    const scattered = fuzzyMatch('out', 'About the mouth')!;
    expect(prefix.score).toBeGreaterThan(scattered.score);
  });

  it('falls back when the word-start preference overshoots', () => {
    // The greedy pass jumps from the "s" inside "csv" to the word-start "s"
    // of "stuff", leaving no "v" to match. The exact substring still exists,
    // so this must match.
    const result = fuzzyMatch('csv', 'Table to CSV convert stuff');
    expect(result).not.toBeNull();
    expect(result?.indices).toEqual([9, 10, 11]);
    // Same shape with a hyphenated name plus appended tag text.
    expect(fuzzyMatch('hi-vis', 'Imported hi-vis imported bookmarks bar')).not.toBeNull();
  });
});

describe('fuzzyFilter', () => {
  const items = [
    { name: 'Outline all links' },
    { name: 'Zap sticky elements' },
    { name: 'Copy page as Markdown link' },
    { name: 'About long outtakes' },
  ];

  it('keeps original order for an empty query', () => {
    const ranked = fuzzyFilter(items, '', (i) => i.name);
    expect(ranked.map((r) => r.item.name)).toEqual(items.map((i) => i.name));
  });

  it('ranks the best match first', () => {
    const ranked = fuzzyFilter(items, 'outl', (i) => i.name);
    expect(ranked[0]?.item.name).toBe('Outline all links');
  });

  it('drops non-matching items', () => {
    const ranked = fuzzyFilter(items, 'zap', (i) => i.name);
    expect(ranked).toHaveLength(1);
    expect(ranked[0]?.item.name).toBe('Zap sticky elements');
  });
});
