import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readHubDescriptor, writeHubDescriptor } from '../../../src/workspace/sharing/hub-descriptor';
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
