import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { identityIsUnknown, projectDeclaredIn } from '../../../../src/workspace/registry/identity/declared-project';
import { projectIdOf, shownNameOf } from '../../../../src/workspace/registry/identity/project-identity';

let folder: string;

beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-cucumber-declared-'));
});

afterEach(() => {
  fs.rmSync(folder, { recursive: true, force: true });
});

const write = (text: string) => fs.writeFileSync(path.join(folder, 'semantic-cucumber.json'), text);
const declare = (project: unknown) => write(JSON.stringify({ project }));
const orders = () => ({ path: folder, name: '@shop/orders' });

describe('a project that declares its identity', () => {
  it('is known by the id it declares, and shown under the name it chose', () => {
    declare({ id: 'k3v9x2mq4tza', name: ' Commandes // v2 ' });

    expect(projectIdOf(orders())).toBe('k3v9x2mq4tza');
    expect(shownNameOf(orders())).toBe('Commandes // v2');
  });

  it('keeps the name of its package when it declares its id alone', () => {
    declare({ id: 'k3v9x2mq4tza' });

    expect(shownNameOf(orders())).toBe('@shop/orders');
  });

  it('is read again once its file changes', () => {
    declare({ id: 'shop-orders', name: 'Orders' });
    expect(shownNameOf(orders())).toBe('Orders');

    declare({ id: 'shop-orders', name: 'Commandes' });

    expect(shownNameOf(orders())).toBe('Commandes');
  });
});

describe('a project that declares none', () => {
  it('is known by the id its name gives, and shown under that name', () => {
    expect([projectIdOf(orders()), shownNameOf(orders())]).toEqual(['shop-orders', '@shop/orders']);
    expect(identityIsUnknown(folder)).toBe(false);

    write(JSON.stringify({ root: 'test' }));

    expect([projectIdOf(orders()), shownNameOf(orders())]).toEqual(['shop-orders', '@shop/orders']);
    expect(identityIsUnknown(folder)).toBe(false);
  });
});

describe('a project whose declaration cannot be used', () => {
  it.each([
    ['a file being edited', '{ "project": {'],
    ['a name without an id', '{ "project": { "name": "Orders" } }'],
    ['an id that names no folder', '{ "project": { "id": "../orders" } }'],
    ['a project that is no object', '{ "project": "shop-orders" }'],
    ['a file that is no object', '[]'],
    ['an empty name', '{ "project": { "id": "shop-orders", "name": " " } }'],
  ])('says so, for nothing to be written under a guess: %s', (_case, text) => {
    write(text);

    expect(identityIsUnknown(folder)).toBe(true);
    expect(projectDeclaredIn(folder)).toBeUndefined();
  });

  it('keeps the identity last read from it: a file being edited does not move the project', () => {
    declare({ id: 'k3v9x2mq4tza', name: 'Orders' });
    expect(projectIdOf(orders())).toBe('k3v9x2mq4tza');

    for (const edited of ['{ "project": {', '{ "project": "k3" }', '[ ]']) {
      write(edited);
      expect([projectIdOf(orders()), shownNameOf(orders())]).toEqual(['k3v9x2mq4tza', 'Orders']);
    }
  });
});
