import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NewerStore, storeIsNewer } from '../../../src/workspace/history/store-format';
import { ProjectStore } from '../../../src/workspace/history/project-store';
import { snapshot } from './history-fixtures';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'store-format-'));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('a store written by a later version of the library', () => {
  it('is told by the number at its root', () => {
    fs.writeFileSync(path.join(root, 'format.json'), JSON.stringify({ format: 99 }));

    expect(storeIsNewer(root)).toBe(true);
  });

  it('is not a store without a number, nor one of the format this library writes, nor a folder that does not exist yet', () => {
    expect(storeIsNewer(root)).toBe(false);
    expect(storeIsNewer(path.join(root, 'absent'))).toBe(false);
    fs.writeFileSync(path.join(root, 'format.json'), JSON.stringify({ format: 2 }));
    expect(storeIsNewer(root)).toBe(false);
  });

  it('is taken for one when its number cannot be read: nothing says this version knows its layout', () => {
    fs.writeFileSync(path.join(root, 'format.json'), '{"format":');

    expect(storeIsNewer(root)).toBe(true);
  });
});

describe('a store this version writes in', () => {
  it('is marked with its format at the first write', () => {
    new ProjectStore(root).describe({ id: 'shop', name: 'shop' });

    expect(JSON.parse(fs.readFileSync(path.join(root, 'format.json'), 'utf8'))).toEqual({ format: 2 });
  });

  // Its files take the forms of this version: under the former number, an earlier version would misread them.
  it('takes this version’s number at the first write, not when it is only read', () => {
    const format = path.join(root, 'format.json');
    fs.writeFileSync(format, JSON.stringify({ format: 1 }));
    const store = new ProjectStore(root);

    store.projects();
    expect(JSON.parse(fs.readFileSync(format, 'utf8'))).toEqual({ format: 1 });

    store.history.record('shop', snapshot({}, { commit: 'a1' }));
    expect(JSON.parse(fs.readFileSync(format, 'utf8'))).toEqual({ format: 2 });
  });

  it('is left alone from the moment a later version takes it over, even once opened', () => {
    const store = new ProjectStore(root);
    store.history.record('shop', snapshot({}, { commit: 'a1' }));
    fs.writeFileSync(path.join(root, 'format.json'), JSON.stringify({ format: 99 }));

    expect(() => store.describe({ id: 'shop', name: 'shop' })).toThrow(NewerStore);
    expect(() => store.history.record('shop', snapshot({}, { commit: 'b2' }))).toThrow(NewerStore);
    expect(() => store.history.remove('shop', () => true)).toThrow(NewerStore);

    expect(store.history.track('shop', 'main').map((point) => point.revision.commit)).toEqual(['a1']);
  });
});
