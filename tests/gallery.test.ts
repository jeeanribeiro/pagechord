import { describe, expect, it } from 'vitest';
import { galleryScripts, STARTER_GALLERY } from '../lib/gallery';
import { buildCaptureSource } from '../lib/exec';

describe('STARTER_GALLERY', () => {
  it('ships around ten curated scripts', () => {
    expect(STARTER_GALLERY.length).toBeGreaterThanOrEqual(8);
    expect(STARTER_GALLERY.length).toBeLessThanOrEqual(14);
  });

  it('has unique names', () => {
    const names = STARTER_GALLERY.map((e) => e.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('every entry has an icon, tags, and notes', () => {
    for (const entry of STARTER_GALLERY) {
      expect(entry.icon.length).toBeGreaterThan(0);
      expect(entry.tags.length).toBeGreaterThan(0);
      expect(entry.notes.length).toBeGreaterThan(10);
    }
  });

  it('every script is syntactically valid JavaScript', () => {
    for (const entry of STARTER_GALLERY) {
      // new Function throws on syntax errors without executing the body.
      expect(() => new Function(entry.code), entry.name).not.toThrow();
    }
  });

  it('no script loads remote code', () => {
    for (const entry of STARTER_GALLERY) {
      expect(entry.code, entry.name).not.toMatch(/import\s*\(|appendChild\(script|\.src\s*=/);
    }
  });

  it('stays wrappable by the capture harness', () => {
    for (const entry of STARTER_GALLERY) {
      expect(() => new Function(buildCaptureSource(entry.code)), entry.name).not.toThrow();
    }
  });

  it('pins a few scripts for the palette', () => {
    const pinned = STARTER_GALLERY.filter((e) => e.pinned);
    expect(pinned.length).toBeGreaterThanOrEqual(2);
    expect(pinned.length).toBeLessThanOrEqual(4);
  });
});

describe('galleryScripts', () => {
  it('materializes entries with ids and timestamps', () => {
    let n = 0;
    const scripts = galleryScripts(() => `id-${n++}`, 1234);
    expect(scripts).toHaveLength(STARTER_GALLERY.length);
    expect(scripts[0]).toMatchObject({ id: 'id-0', createdAt: 1234, updatedAt: 1234 });
    expect(scripts.every((s) => s.world === 'MAIN')).toBe(true);
  });
});
