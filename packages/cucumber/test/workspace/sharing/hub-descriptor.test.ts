import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { writeHubDescriptor } from '../../../src/workspace/sharing/hub-descriptor';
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
