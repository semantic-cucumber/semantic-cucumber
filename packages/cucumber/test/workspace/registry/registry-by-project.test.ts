import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { ProjectRegistry } from '../../../src/workspace/registry/project-registry';

let home: string;
let file: string;

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-cucumber-by-project-'));
  file = path.join(home, 'state', 'projects.json');
  fs.mkdirSync(path.dirname(file));
});

const at = (day: number): Date => new Date(Date.UTC(2026, 11, day));
const day = (number: number): string => at(number).toISOString();
const written = () => JSON.parse(fs.readFileSync(file, 'utf8')) as { format: number; projects: { id: string; name: string; clones: { path: string }[] }[] };
const backup = () => path.join(home, 'state', 'projects.json.v1');

function clone(folder: string, project?: { id: string; name?: string }): string {
  const directory = path.join(home, folder);
  fs.mkdirSync(directory, { recursive: true });
  if (project !== undefined) fs.writeFileSync(path.join(directory, 'semantic-cucumber.json'), JSON.stringify({ project }));
  return directory;
}

describe('the registry, a project an entry', () => {
  it('holds the clones of a project under it, each with its own run', () => {
    const orders = { id: 'k3v9x2mq4tza', name: 'Commandes' };
    const [first, second] = [clone('one/orders', orders), clone('two/orders', orders)];
    const registry = new ProjectRegistry(file);

    registry.record({ path: first, name: '@shop/orders', at: at(1), run: { at: at(1), report: 'one.html' } });
    registry.record({ path: second, name: '@shop/orders', at: at(2) });

    expect(written()).toEqual({
      format: 2,
      projects: [
        {
          id: 'k3v9x2mq4tza',
          name: 'Commandes',
          clones: [
            { path: first, name: '@shop/orders', lastUsed: day(1), lastRun: day(1), report: 'one.html' },
            { path: second, name: '@shop/orders', lastUsed: day(2) },
          ],
        },
      ],
    });
  });

  it('moves a clone to the project its file names now: that file has the last word', () => {
    const orders = clone('orders');
    const registry = new ProjectRegistry(file);
    registry.record({ path: orders, name: 'orders', at: at(1) });
    expect(written().projects.map(({ id }) => id)).toEqual(['orders']);

    clone('orders', { id: 'k3v9x2mq4tza' });
    registry.record({ path: orders, name: 'orders', at: at(2) });

    expect(written().projects.map(({ id, clones }) => [id, clones.length])).toEqual([['k3v9x2mq4tza', 1]]);
  });

  it('keeps a clone whose folder is missing under its project, with the name it bore', () => {
    const [first, other] = [path.join(home, 'unplugged', 'orders'), clone('billing')];
    const registry = new ProjectRegistry(file);
    fs.writeFileSync(file, JSON.stringify({ format: 2, projects: [{ id: 'k3v9x2mq4tza', name: 'Commandes', clones: [{ path: first, name: '@shop/orders', lastUsed: day(1) }] }] }));

    registry.record({ path: other, name: 'billing', at: at(2) });

    expect(written().projects.map(({ id, name }) => [id, name])).toEqual([['k3v9x2mq4tza', 'Commandes'], ['billing', 'billing']]);
    expect(registry.missing()).toMatchObject([{ path: first, shownName: 'Commandes' }]);
  });

  it('copies aside a list it cannot read, before it writes a new one', () => {
    fs.writeFileSync(file, '{ "format": 2, "projects": [');

    new ProjectRegistry(file).record({ path: clone('billing'), name: 'billing', at: at(1) });

    expect(fs.readFileSync(`${file}.unreadable`, 'utf8')).toBe('{ "format": 2, "projects": [');
    expect(written().projects.map(({ id }) => id)).toEqual(['billing']);
  });

  it('keeps under its project a clone whose file is being edited', () => {
    const orders = clone('orders', { id: 'k3v9x2mq4tza' });
    new ProjectRegistry(file).record({ path: orders, name: 'orders', at: at(1) });
    const edited = clone('edited');
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(orders, edited));
    fs.writeFileSync(path.join(edited, 'semantic-cucumber.json'), '{ "project": {');

    new ProjectRegistry(file).record({ path: edited, name: 'orders', at: at(2) });

    expect(written().projects.map(({ id }) => id)).toEqual(['k3v9x2mq4tza']);
  });

  it('keeps what a later version added to the file, to a project and to a clone', () => {
    const orders = clone('orders');
    fs.writeFileSync(file, JSON.stringify({ format: 2, machine: 'desk', projects: [{ id: 'orders', name: 'orders', colour: 'red', clones: [{ path: orders, name: 'orders', lastUsed: day(1), pinned: true }] }] }));

    new ProjectRegistry(file).record({ path: orders, name: 'orders', at: at(2) });

    expect(written()).toEqual({ format: 2, machine: 'desk', projects: [{ id: 'orders', name: 'orders', colour: 'red', clones: [{ path: orders, name: 'orders', lastUsed: day(2), pinned: true }] }] });
  });
});

describe('a registry of the first format, a folder an entry', () => {
  const former = () => {
    const orders = { id: 'k3v9x2mq4tza', name: 'Commandes' };
    const [first, second, billing] = [clone('one/orders', orders), clone('two/orders', orders), clone('billing')];
    const gone = path.join(home, 'unplugged', 'shipping');
    const launch = { path: first, name: '@shop/orders', root: first, runFile: 'run.json', runArguments: [], node: 'node' };
    const content = JSON.stringify({
      machine: 'desk',
      projects: [
        { path: first, name: '@shop/orders', lastUsed: day(1), lastRun: day(1), report: 'one.html', model: 'one.json', front: false, launch },
        { path: billing, name: 'billing', lastUsed: day(2), pinned: true },
        { path: second, name: '@shop/orders', lastUsed: day(3) },
        { path: gone, name: '@shop/shipping', lastUsed: day(4), lastRun: day(4) },
      ],
      refusedGroupings: [[first, billing]],
    });
    fs.writeFileSync(file, content);
    return { first, second, billing, gone, launch, content };
  };

  it('is read as it is, and nothing is written', () => {
    const { first, second, billing, gone, launch, content } = former();
    const registry = new ProjectRegistry(file);

    expect(registry.list().map((project) => project.path)).toEqual([second, billing, first]);
    expect(registry.list()[2]).toMatchObject({ lastRun: day(1), report: 'one.html', launch });
    expect(registry.missing()).toMatchObject([{ path: gone, lastRun: day(4) }]);
    expect(registry.refusedGroupings()).toEqual([[first, billing]]);
    expect(fs.readFileSync(file, 'utf8')).toBe(content);
    expect(fs.readdirSync(path.dirname(file))).toEqual(['projects.json']);
  });

  it('becomes entries by project at the first record, nothing lost, the former file kept beside', () => {
    const { first, second, billing, gone, launch, content } = former();

    new ProjectRegistry(file).record({ path: billing, name: 'billing', at: at(5) });

    expect(written()).toEqual({
      format: 2,
      machine: 'desk',
      projects: [
        {
          id: 'k3v9x2mq4tza',
          name: 'Commandes',
          clones: [
            { path: first, name: '@shop/orders', lastUsed: day(1), lastRun: day(1), report: 'one.html', model: 'one.json', front: false, launch, formerIds: ['shop-orders'] },
            { path: second, name: '@shop/orders', lastUsed: day(3) },
          ],
        },
        { id: 'shop-shipping', name: '@shop/shipping', clones: [{ path: gone, name: '@shop/shipping', lastUsed: day(4), lastRun: day(4) }] },
        { id: 'billing', name: 'billing', clones: [{ path: billing, name: 'billing', lastUsed: day(5), pinned: true }] },
      ],
      refusedGroupings: [[first, billing]],
    });
    expect(fs.readFileSync(backup(), 'utf8')).toBe(content);
  });

  it('keeps the first copy it made, whatever is written after', () => {
    const { billing, content } = former();
    const registry = new ProjectRegistry(file);
    registry.record({ path: billing, name: 'billing', at: at(5) });
    fs.writeFileSync(file, JSON.stringify({ projects: [] }));

    registry.record({ path: billing, name: 'billing', at: at(6) });

    expect(fs.readFileSync(backup(), 'utf8')).toBe(content);
  });
});
