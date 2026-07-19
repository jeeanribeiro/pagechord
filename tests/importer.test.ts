import { beforeEach, describe, expect, it } from 'vitest';
import {
  candidatesToScripts,
  findBookmarklets,
  parseImport,
  serializeExport,
  type BookmarkNodeLike,
} from '../lib/importer';
import { createBookmarklet } from '../lib/types';
import { installFakeChrome } from './fake-chrome';

beforeEach(() => {
  installFakeChrome();
});

const tree: BookmarkNodeLike[] = [
  {
    title: '',
    children: [
      {
        title: 'Bookmarks bar',
        children: [
          { title: 'Regular site', url: 'https://example.com' },
          { title: 'Say hi', url: 'javascript:alert(%22hi%22)' },
          {
            title: 'Tools',
            children: [
              { title: 'Zap', url: 'javascript:void(document.body.remove())' },
              { title: 'Nested folder', children: [{ title: 'Deep', url: 'javascript:1' }] },
            ],
          },
        ],
      },
    ],
  },
];

describe('findBookmarklets', () => {
  it('finds only javascript: bookmarks, decoded', () => {
    const found = findBookmarklets(tree);
    expect(found.map((f) => f.name)).toEqual(['Say hi', 'Zap', 'Deep']);
    expect(found[0]?.code).toBe('alert("hi")');
  });

  it('records folder paths', () => {
    const found = findBookmarklets(tree);
    expect(found[1]?.folderPath).toEqual(['Bookmarks bar', 'Tools']);
    expect(found[2]?.folderPath).toEqual(['Bookmarks bar', 'Tools', 'Nested folder']);
  });

  it('unwraps void(...) wrappers', () => {
    const found = findBookmarklets(tree);
    expect(found[1]?.code).toBe('document.body.remove()');
  });
});

describe('candidatesToScripts', () => {
  it('turns candidates into scripts with folder tags', () => {
    const scripts = candidatesToScripts(findBookmarklets(tree), []);
    expect(scripts).toHaveLength(3);
    expect(scripts[0]).toMatchObject({ name: 'Say hi', code: 'alert("hi")' });
    expect(scripts[1]?.tags).toContain('imported');
    expect(scripts[1]?.tags).toContain('tools');
  });

  it('skips duplicates of existing scripts', () => {
    const existing = [createBookmarklet({ id: 'x', name: 'Say hi', code: 'alert("hi")' })];
    const scripts = candidatesToScripts(findBookmarklets(tree), existing);
    expect(scripts.map((s) => s.name)).toEqual(['Zap', 'Deep']);
  });
});

describe('export / import round-trip', () => {
  it('round-trips scripts and rules', () => {
    const scripts = [
      createBookmarklet({ id: 'a1', name: 'One', code: 'x()', tags: ['t'], pinned: true }),
      createBookmarklet({ id: 'b2', name: 'Two', code: 'y()', world: 'ISOLATED' }),
    ];
    const rules = [{ id: 'r1', scriptId: 'a1', pattern: '*.example.com', enabled: true }];

    const json = serializeExport(scripts, rules);
    const parsed = parseImport(json);

    expect(parsed.scripts).toHaveLength(2);
    expect(parsed.scripts[0]).toMatchObject({ id: 'a1', name: 'One', pinned: true });
    expect(parsed.scripts[1]?.world).toBe('ISOLATED');
    expect(parsed.rules).toEqual(rules);
  });

  it('rejects invalid JSON with a readable error', () => {
    expect(() => parseImport('{oops')).toThrow('Not valid JSON.');
  });

  it('rejects unknown versions', () => {
    expect(() => parseImport('{"version":99,"scripts":[]}')).toThrow(/Unsupported bundle version/);
  });

  it('rejects scripts without name or code', () => {
    expect(() => parseImport('{"version":1,"scripts":[{"name":"x"}]}')).toThrow(/Script #1/);
  });

  it('fills defaults for missing optional fields', () => {
    const parsed = parseImport('{"version":1,"scripts":[{"name":"n","code":"c()"}]}');
    expect(parsed.scripts[0]).toMatchObject({
      world: 'MAIN',
      pinned: false,
      tags: [],
      runCount: 0,
    });
    expect(parsed.scripts[0]?.id).toMatch(/^[a-z0-9]{12}$/);
  });
});
