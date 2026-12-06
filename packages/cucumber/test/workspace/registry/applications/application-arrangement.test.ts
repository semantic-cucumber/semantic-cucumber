import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { arrangementChanges, writeArrangement, type ArrangedProject } from '../../../../src/workspace/registry/applications/application-arrangement';
import { DeclarationRefused } from '../../../../src/workspace/registry/declaration-writing';

let home: string;

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-arrangement-'));
});

afterEach(() => {
  fs.rmSync(home, { recursive: true, force: true });
});

function project(id: string, application?: string, config?: string): ArrangedProject {
  const folder = path.join(home, id);
  fs.mkdirSync(folder);
  if (config !== undefined) fs.writeFileSync(path.join(folder, 'semantic-cucumber.json'), config);
  return { id, name: id, path: folder, ...(application !== undefined ? { application } : {}) };
}

const configOf = (arranged: ArrangedProject): string | undefined => {
  const file = path.join(arranged.path, 'semantic-cucumber.json');
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : undefined;
};

describe('arranging projects into an application', () => {
  it('has the members join it, the projects of it left out leave it, and touches no other', () => {
    const api = project('api', 'Marketplace');
    const front = project('front', 'Marketplace');
    const orders = project('orders', 'shop');
    const user = project('user');
    const tool = project('tool');

    const changes = arrangementChanges([api, front, orders, user, tool], 'Marketplace', new Set(['api', 'orders', 'user']));

    expect(changes.map(({ project: arranged, from, to }) => [arranged.id, from, to])).toEqual([
      ['front', 'Marketplace', undefined],
      ['orders', 'shop', 'Marketplace'],
      ['user', undefined, 'Marketplace'],
    ]);
  });

  it('changes nothing when the members are already the application', () => {
    const api = project('api', 'Marketplace');

    expect(arrangementChanges([api], 'Marketplace', new Set(['api']))).toEqual([]);
  });

  it('writes each file, saying which it had to create', () => {
    const user = project('user');
    const orders = project('orders', undefined, '{\n  "root": "test"\n}\n');

    const written = writeArrangement(arrangementChanges([user, orders], 'Marketplace', new Set(['user', 'orders'])));

    expect(written.map(({ project: arranged, file, outcome }) => [arranged.id, path.relative(home, file), outcome])).toEqual([
      ['user', path.join('user', 'semantic-cucumber.json'), 'created'],
      ['orders', path.join('orders', 'semantic-cucumber.json'), 'changed'],
    ]);
    expect(configOf(user)).toBe('{\n  "application": "Marketplace"\n}\n');
    expect(configOf(orders)).toBe('{\n  "application": "Marketplace",\n  "root": "test"\n}\n');
  });

  it('deletes a file left with nothing to declare, rather than leave an empty one in the project', () => {
    const user = project('user', 'Marketplace', '{\n  "application": "Marketplace"\n}\n');

    const written = writeArrangement(arrangementChanges([user], 'Marketplace', new Set()));

    expect(written.map(({ outcome }) => outcome)).toEqual(['deleted']);
    expect(configOf(user)).toBeUndefined();
  });

  it('writes none when one file cannot be changed, naming it and why', () => {
    const user = project('user');
    const broken = project('broken', undefined, '{ "root": ');

    const writing = () => writeArrangement(arrangementChanges([user, broken], 'Marketplace', new Set(['user', 'broken'])));

    expect(writing).toThrow(DeclarationRefused);
    expect(writing).toThrow('broken: semantic-cucumber.json left as it is: it is not valid JSON');
    expect(configOf(user)).toBeUndefined();
  });
});
