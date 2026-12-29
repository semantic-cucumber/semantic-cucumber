import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { HubRefused } from '../../../src/workspace/sharing/hub-refused';
import { hubTakes, readHubDescriptor, readPagesChoice, writeHubDescriptor } from '../../../src/workspace/sharing/hub-descriptor';
import { scratch } from './hub-fixtures';

let root: string;

beforeEach(() => {
  root = scratch();
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('writing what a repository of results holds', () => {
  it('keeps what a later version of the library added to the file', () => {
    fs.writeFileSync(path.join(root, 'hub.json'), JSON.stringify({ kind: 'project', name: 'orders', identities: ['gitlab.com/shop/orders'] }));

    writeHubDescriptor(root, { kind: 'application', name: 'shop' });

    expect(JSON.parse(fs.readFileSync(path.join(root, 'hub.json'), 'utf8'))).toEqual({ kind: 'application', name: 'shop', identities: ['gitlab.com/shop/orders'] });
  });
});

describe('the project a repository of results is for', () => {
  const held = (file: object) => {
    fs.writeFileSync(path.join(root, 'hub.json'), JSON.stringify(file));
    return readHubDescriptor(root);
  };

  it.each(['../orders', 'Orders // v2', 'Commandes / Été'])('may be called %s: its name leads to no folder, so what is written is read again', (name) => {
    const orders = { kind: 'project', name, id: 'k3v9x2mq4tza' } as const;

    writeHubDescriptor(root, orders);

    expect(readHubDescriptor(root)).toEqual(orders);
  });

  it('is known by its id, whatever it is called since', () => {
    const found = held({ kind: 'project', name: 'Orders', id: 'k3v9x2mq4tza' });

    expect(hubTakes(found, { kind: 'project', name: 'Commandes', id: 'k3v9x2mq4tza' }, ['k3v9x2mq4tza'])).toBe(true);
    expect(hubTakes(found, { kind: 'project', name: 'Orders', id: 'z8w1' }, ['z8w1'])).toBe(false);
  });

  it('is known by the id its name gives in a file written before the id was', () => {
    const found = held({ kind: 'project', name: '@acme/orders' });

    expect(hubTakes(found, { kind: 'project', name: 'Commandes', id: 'acme-orders' }, ['acme-orders'])).toBe(true);
    expect(hubTakes(found, { kind: 'project', name: '@acme/orders', id: 'k3v9x2mq4tza' }, ['k3v9x2mq4tza'])).toBe(false);
  });

  it('is not read from an id that would lead out of its folder', () => {
    for (const id of ['', '..', '../orders', 'a/b', 12]) expect(held({ kind: 'project', name: 'Orders', id })).toBe('unreadable');
  });

  it('leaves no id behind when an application takes the repository', () => {
    writeHubDescriptor(root, { kind: 'project', name: 'Orders', id: 'orders' });
    writeHubDescriptor(root, { kind: 'application', name: 'shop' });

    expect(JSON.parse(fs.readFileSync(path.join(root, 'hub.json'), 'utf8'))).toEqual({ kind: 'application', name: 'shop' });
  });
});

describe('an application whose name its pages cannot be written under', () => {
  it.each(['', '..', '../shop', 'Shop // B2B', 'shop\\b2b'])('named %j, is refused before the file changes', (name) => {
    writeHubDescriptor(root, { kind: 'application', name: 'shop' });
    const before = fs.readFileSync(path.join(root, 'hub.json'), 'utf8');

    expect(() => writeHubDescriptor(root, { kind: 'application', name })).toThrow(HubRefused);

    expect(fs.readFileSync(path.join(root, 'hub.json'), 'utf8')).toBe(before);
  });
});

describe('the choice of a repository to publish pages', () => {
  it('is none until someone made it, stays through later publications, and changes when made again', () => {
    writeHubDescriptor(root, { kind: 'project', name: 'orders', id: 'orders' });
    expect(readPagesChoice(root)).toBeUndefined();

    writeHubDescriptor(root, { kind: 'project', name: 'orders', id: 'orders' }, true);
    writeHubDescriptor(root, { kind: 'application', name: 'shop' });
    expect(readPagesChoice(root)).toBe(true);

    writeHubDescriptor(root, { kind: 'application', name: 'shop' }, false);
    expect(readPagesChoice(root)).toBe(false);
  });

  it('is not made when the file holds something else there: pages are never put online on a guess', () => {
    fs.writeFileSync(path.join(root, 'hub.json'), JSON.stringify({ kind: 'project', name: 'orders', pages: 'yes' }));

    expect(readPagesChoice(root)).toBe('undecided');
  });
});

describe('reading what a repository of results holds', () => {
  const holding = (name: string) => {
    fs.writeFileSync(path.join(root, 'hub.json'), JSON.stringify({ kind: 'application', name }));
    return readHubDescriptor(root);
  };

  it('takes a name its pages can be written under, a scoped package name included', () => {
    expect(holding('Café orders')).toEqual({ kind: 'application', name: 'Café orders' });
    expect(holding('@shop/orders')).toEqual({ kind: 'application', name: '@shop/orders' });
  });

  it('does not take a name that would write its pages out of their folder', () => {
    for (const name of ['', '.', '..', '../outside', 'shop/../..', '/root', 'shop\\..']) expect(holding(name)).toBe('unreadable');
  });
});
