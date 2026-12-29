import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { currentSurface, exportedNamesIn, frozenSurface, keysOf, publishedSubpaths, readSubpaths, surfaceDepartures } from './public-surface';

describe('the public surface of the published packages', () => {
  it('reads every subpath a published package exports, and no other', () => {
    const read = Object.fromEntries(Object.entries(readSubpaths()).map(([name, subpaths]) => [name, [...subpaths].sort()]));
    const published = Object.fromEntries(Object.entries(publishedSubpaths()).map(([name, subpaths]) => [name, [...subpaths].sort()]));

    expect(read).toEqual(published);
  });

  // An addition or a removal is decided, then frozen by `npx tsx tools/public-surface/cli.ts write`.
  it('exports the names frozen, each departure named', () => {
    expect(surfaceDepartures(frozenSurface(), currentSurface())).toEqual([]);
  }, 60_000);
});

describe('the names under a namespace', () => {
  const UNDER = 'Adapters.';
  const entries = ['@semantic-cucumber/system', '@semantic-cucumber/cucumber', '@semantic-cucumber/playwright'];

  it('are exported nowhere beside it, so that an editor offers one way to write each', () => {
    const surface = currentSurface();
    const under = new Set(surface['@semantic-cucumber/system']!['./adapters']!.filter((name) => name.startsWith(UNDER)).map((name) => name.slice(UNDER.length)));

    expect([...under]).toEqual(expect.arrayContaining(['sqlEngine', 'SqlClient', 'PushClient', 'BrowserClient']));
    for (const name of entries) expect(surface[name]!['.']!.filter((exported) => under.has(exported))).toEqual([]);
  }, 60_000);
});

describe('the departures from the frozen surface', () => {
  it('names each name added or removed, with its package and subpath', () => {
    const frozen = { '@scope/a': { '.': ['kept', 'removed'] }, '@scope/b': { './gone': ['old'] } };
    const current = { '@scope/a': { '.': ['added', 'kept'] }, '@scope/b': { './new': ['fresh'] } };

    expect(surfaceDepartures(frozen, current)).toEqual(['+ @scope/a . added', '- @scope/a . removed', '- @scope/b ./gone old', '+ @scope/b ./new fresh']);
  });
});

describe('the keys a schema accepts', () => {
  it('names each by its path, a name the user chooses as a star', () => {
    const stacks = { type: 'object', additionalProperties: { type: 'object', properties: { tags: { type: 'string' } } } } as const;

    expect(keysOf({ type: 'object', properties: { root: { type: 'string' }, stacks } })).toEqual(['root', 'stacks', 'stacks.*.tags']);
  });
});

describe('the names a module exports', () => {
  it('names each member of an exported object of functions, as a removal from it changes what a project may call', () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'public-surface-'));
    const file = path.join(folder, 'index.ts');
    fs.writeFileSync(file, 'export const Registry = { make: () => 1, forget(): void {} };\nexport class Store { static open(): Store { return new Store(); } }\nexport function plain(): void {}\nexport type Shape = { field: string };\n');
    try {
      expect(exportedNamesIn(file)).toEqual(['Registry', 'Registry.forget', 'Registry.make', 'Shape', 'Store', 'plain']);
    } finally {
      fs.rmSync(folder, { recursive: true, force: true });
    }
  });

  it('leaves out what the build strips from the published declarations, which no project can name', () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'public-surface-'));
    const file = path.join(folder, 'index.ts');
    fs.writeFileSync(file, '/** @internal */\nexport const hidden = { make: () => 1 };\nexport const shown = 1;\n/** @internal */\nexport interface Merged { a: 1 }\nexport interface Merged { b: 1 }\n');
    try {
      expect(exportedNamesIn(file)).toEqual(['Merged', 'shown']);
    } finally {
      fs.rmSync(folder, { recursive: true, force: true });
    }
  });

  it('names each type declared under a namespace, which a project writes as it writes a function of it', () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'public-surface-'));
    const file = path.join(folder, 'index.ts');
    fs.writeFileSync(file, 'export namespace Ports { export interface Client { close(): void } export type Value = string | number }\nexport const Ports = { make: () => 1 };\n');
    try {
      expect(exportedNamesIn(file)).toEqual(['Ports', 'Ports.Client', 'Ports.Value', 'Ports.make']);
    } finally {
      fs.rmSync(folder, { recursive: true, force: true });
    }
  });
});
