import { describe, expect, it } from 'vitest';
import {
  findMatchingRules,
  hostFromUrl,
  matchesHost,
  normalizeHostPattern,
  toOriginPattern,
} from '../lib/rules';
import type { AutoRunRule } from '../lib/types';

describe('normalizeHostPattern', () => {
  it('accepts bare hosts', () => {
    expect(normalizeHostPattern('example.com')).toBe('example.com');
    expect(normalizeHostPattern('  Sub.Example.COM ')).toBe('sub.example.com');
  });

  it('accepts wildcard hosts', () => {
    expect(normalizeHostPattern('*.example.com')).toBe('*.example.com');
  });

  it('extracts the host from full URLs', () => {
    expect(normalizeHostPattern('https://news.ycombinator.com/item?id=1')).toBe(
      'news.ycombinator.com',
    );
  });

  it('strips ports and paths', () => {
    expect(normalizeHostPattern('localhost:8080/foo')).toBe('localhost');
  });

  it('rejects garbage', () => {
    expect(normalizeHostPattern('')).toBeNull();
    expect(normalizeHostPattern('*.')).toBeNull();
    expect(normalizeHostPattern('not a host')).toBeNull();
  });
});

describe('matchesHost', () => {
  it('matches exact hosts', () => {
    expect(matchesHost('example.com', 'example.com')).toBe(true);
    expect(matchesHost('example.com', 'sub.example.com')).toBe(false);
  });

  it('matches wildcard patterns including the bare domain', () => {
    expect(matchesHost('*.example.com', 'example.com')).toBe(true);
    expect(matchesHost('*.example.com', 'a.example.com')).toBe(true);
    expect(matchesHost('*.example.com', 'a.b.example.com')).toBe(true);
    expect(matchesHost('*.example.com', 'notexample.com')).toBe(false);
  });
});

describe('toOriginPattern', () => {
  it('builds Chrome match patterns', () => {
    expect(toOriginPattern('example.com')).toBe('*://example.com/*');
    expect(toOriginPattern('*.example.com')).toBe('*://*.example.com/*');
  });
});

describe('hostFromUrl', () => {
  it('returns hosts for http(s) URLs only', () => {
    expect(hostFromUrl('https://example.com/x')).toBe('example.com');
    expect(hostFromUrl('http://localhost:43170/')).toBe('localhost');
    expect(hostFromUrl('chrome://extensions')).toBeNull();
    expect(hostFromUrl('not a url')).toBeNull();
  });
});

describe('findMatchingRules', () => {
  const rules: AutoRunRule[] = [
    { id: '1', scriptId: 'a', pattern: 'example.com', enabled: true },
    { id: '2', scriptId: 'b', pattern: '*.example.com', enabled: true },
    { id: '3', scriptId: 'c', pattern: 'example.com', enabled: false },
  ];

  it('returns enabled rules matching the host', () => {
    const matched = findMatchingRules(rules, 'example.com');
    expect(matched.map((r) => r.id)).toEqual(['1', '2']);
  });

  it('skips disabled rules', () => {
    expect(findMatchingRules(rules, 'example.com').some((r) => r.id === '3')).toBe(false);
  });
});
