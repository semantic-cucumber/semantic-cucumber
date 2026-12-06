import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contentTypeOfFileName, factsOfServedFile, servedFileFrom } from '../../src/http/served-file';

function projectWith(files: Record<string, Uint8Array>): string {
  const root = mkdtempSync(join(tmpdir(), 'served-file-'));
  for (const [path, bytes] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), bytes);
  }
  return root;
}

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00]);

describe('a file a mock serves', () => {
  it('is read from the root of the project, its type told by its extension', () => {
    const root = projectWith({ 'fixtures/beach.jpg': JPEG });

    expect(servedFileFrom('fixtures/beach.jpg', {}, root)).toEqual({ name: 'fixtures/beach.jpg', contentType: 'image/jpeg', bytes: JPEG });
  });

  it('takes the type it is given over the one of its extension', () => {
    const root = projectWith({ 'fixtures/export.bin': JPEG });

    expect(servedFileFrom('fixtures/export.bin', { contentType: 'application/octet-stream' }, root).contentType).toBe('application/octet-stream');
  });

  it('is refused when its extension says no type and none is given, rather than guessed', () => {
    const root = projectWith({ 'fixtures/export.bin': JPEG });

    expect(() => servedFileFrom('fixtures/export.bin', {}, root)).toThrow(/fixtures\/export\.bin.*contentType/s);
  });

  it('is refused by its path when it does not exist', () => {
    const root = projectWith({});

    expect(() => servedFileFrom('fixtures/missing.png', {}, root)).toThrow(/fixtures\/missing\.png/);
  });

  it('is kept in the journal by its name, type and size, never its bytes', () => {
    expect(factsOfServedFile({ name: 'fixtures/beach.jpg', contentType: 'image/jpeg', bytes: JPEG })).toEqual({
      name: 'fixtures/beach.jpg',
      contentType: 'image/jpeg',
      size: 5,
    });
  });
});

describe('the type of a file, told by its extension', () => {
  it.each([
    ['photo.jpg', 'image/jpeg'],
    ['photo.JPEG', 'image/jpeg'],
    ['logo.png', 'image/png'],
    ['anim.gif', 'image/gif'],
    ['photo.webp', 'image/webp'],
    ['icon.svg', 'image/svg+xml'],
    ['invoice.pdf', 'application/pdf'],
    ['export.csv', 'text/csv'],
    ['notes.txt', 'text/plain'],
    ['feed.xml', 'application/xml'],
    ['page.html', 'text/html'],
  ])('%s is served as %s', (name, contentType) => {
    expect(contentTypeOfFileName(name)).toBe(contentType);
  });

  it('is unknown for an extension outside the list, and for a name without one', () => {
    expect(contentTypeOfFileName('archive.bin')).toBeUndefined();
    expect(contentTypeOfFileName('README')).toBeUndefined();
  });
});
