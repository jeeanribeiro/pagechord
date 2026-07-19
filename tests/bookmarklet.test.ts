import { describe, expect, it } from 'vitest';
import {
  decodeBookmarklet,
  encodeBookmarklet,
  isBookmarkletUrl,
  normalizeSource,
  suggestName,
} from '../lib/bookmarklet';

describe('isBookmarkletUrl', () => {
  it('accepts javascript: URLs case-insensitively', () => {
    expect(isBookmarkletUrl('javascript:alert(1)')).toBe(true);
    expect(isBookmarkletUrl('JavaScript:void(0)')).toBe(true);
    expect(isBookmarkletUrl('  javascript:x()')).toBe(true);
  });

  it('rejects everything else', () => {
    expect(isBookmarkletUrl('https://example.com')).toBe(false);
    expect(isBookmarkletUrl('javascriptx:1')).toBe(false);
    expect(isBookmarkletUrl(undefined)).toBe(false);
    expect(isBookmarkletUrl(null)).toBe(false);
  });
});

describe('decodeBookmarklet', () => {
  it('decodes percent-encoded bodies', () => {
    expect(decodeBookmarklet('javascript:alert(%22hi%22)')).toBe('alert("hi")');
  });

  it('returns raw body when decoding fails (partially encoded)', () => {
    // A lone % makes decodeURIComponent throw.
    expect(decodeBookmarklet('javascript:alert("100%")')).toBe('alert("100%")');
  });

  it('round-trips with encodeBookmarklet', () => {
    const code = 'const x = "héllo world"; alert(x + \'!\');';
    expect(decodeBookmarklet(encodeBookmarklet(code))).toBe(code);
  });
});

describe('normalizeSource', () => {
  it('unwraps void(...) wrappers', () => {
    expect(normalizeSource('void(document.title="x")')).toBe('document.title="x"');
    expect(normalizeSource('void ( foo() ) ;')).toBe('foo()');
  });

  it('leaves ordinary code alone', () => {
    expect(normalizeSource('alert(1)')).toBe('alert(1)');
    // void used mid-expression must not be unwrapped.
    expect(normalizeSource('a = void(0); b()')).toBe('a = void(0); b()');
  });
});

describe('suggestName', () => {
  it('uses the first line comment', () => {
    expect(suggestName('// Zap ads\nremoveAds()')).toBe('Zap ads');
  });

  it('falls back when there is no comment', () => {
    expect(suggestName('alert(1)', 'Imported')).toBe('Imported');
  });
});
