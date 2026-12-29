import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ProjectStore } from '../../../src/workspace/history/project-store';
import type { ProjectOrigin } from '../../../src/workspace/registry/identity/project-origin';
import { gitWithoutPrompt } from '../../../src/workspace/sharing/git-runner';
import { collectIntoHub } from '../../../src/workspace/sharing/hub-collect';
import { fetchFromHub } from '../../../src/workspace/sharing/hub-fetch';
import { HubRefused } from '../../../src/workspace/sharing/hub-refused';
import { publishToHub } from '../../../src/workspace/sharing/publication/hub-publication';
import { bareRepository, cloned, scratch, storeWith } from './hub-fixtures';

const ORDERS: ProjectOrigin = { roots: ['r1'], repository: 'git@example.com:shop/orders.git' };
const BILLING: ProjectOrigin = { roots: ['r2'], repository: 'git@example.com:shop/billing.git' };
const REFUSED = new HubRefused('other-address', 'copied, copied (git@example.com:shop/orders.git), copied (git@example.com:shop/billing.git)');
const shop = { kind: 'application', name: 'shop' } as const;

let root: string;
let repository: string;

beforeEach(() => {
  root = scratch();
  repository = bareRepository(root);
});

function storeFrom(origin: ProjectOrigin, commit: string): ProjectStore {
  const store = storeWith(root, 'copied', [commit], 'shop');
  store.describe({ id: 'copied', name: 'copied', application: 'shop', ...origin });
  return store;
}

const publish = (store: ProjectStore, projects: readonly string[] = ['copied']) => publishToHub({ url: repository, descriptor: shop, projects, store }, gitWithoutPrompt);
const commitsIn = (store: string): string[] => fs.readFileSync(path.join(store, 'projects', 'copied', 'history', 'main.jsonl'), 'utf8').trim().split('\n').map((line) => JSON.parse(line).revision.commit);

describe('two projects of different repositories under one id', () => {
  it('are not published together: nothing is pushed', () => {
    publish(storeFrom(ORDERS, 'o1'));

    expect(() => publish(storeFrom(BILLING, 'b1'))).toThrow(REFUSED);

    expect(commitsIn(cloned(repository, root))).toEqual(['o1']);
  });

  it('are not fetched together: the store of the machine is left as it was', () => {
    publish(storeFrom(BILLING, 'b1'));
    const machine = storeFrom(ORDERS, 'o1');

    expect(() => fetchFromHub({ url: repository, descriptor: shop, projects: ['copied'] }, machine, gitWithoutPrompt)).toThrow(HubRefused);

    expect(commitsIn(machine.root)).toEqual(['o1']);
  });

  it('are not fetched together, and no other project of the repository is either: refused before anything is merged', () => {
    publishToHub({ url: repository, descriptor: shop, projects: ['api'], store: storeWith(root, 'api', ['a1'], 'shop') }, gitWithoutPrompt);
    publish(storeFrom(BILLING, 'b1'));
    const machine = storeFrom(ORDERS, 'o1');

    expect(() => fetchFromHub({ url: repository, descriptor: shop, projects: ['api', 'copied'] }, machine, gitWithoutPrompt)).toThrow(HubRefused);

    expect(machine.projects().map(({ id }) => id)).toEqual(['copied']);
  });

  it('are not collected together: a job leaves the unknown address out, says so, and publishes the others', () => {
    publish(storeFrom(ORDERS, 'o1'));
    const folder = path.join(root, 'artifacts');
    const shallow: ProjectOrigin = { repository: BILLING.repository! };
    [storeFrom(ORDERS, 'o2'), storeFrom(shallow, 'b2'), storeWith(root, 'api', ['a1'], 'shop')].forEach((store, index) => fs.cpSync(store.root, path.join(folder, String(index)), { recursive: true }));

    const collected = collectIntoHub({ folders: [folder], repository: cloned(repository, root), url: repository }, gitWithoutPrompt);

    expect(collected).toMatchObject({ outcome: 'published', projects: 2, leftOut: [REFUSED.said] });
    expect(commitsIn(cloned(repository, root)).sort()).toEqual(['o1', 'o2']);
  });
});

describe('two suites of one repository under one id', () => {
  it('are not collected together: a job leaves the folder nobody accepted out, both folders said', () => {
    publish(storeFrom({ ...ORDERS, pathInRepository: 'orders' }, 'o1'));
    const folder = path.join(root, 'artifacts');
    fs.cpSync(storeFrom({ ...ORDERS, pathInRepository: 'apps/orders' }, 'o2').root, path.join(folder, '0'), { recursive: true });

    const collected = collectIntoHub({ folders: [folder], repository: cloned(repository, root), url: repository }, gitWithoutPrompt);

    expect(collected).toMatchObject({ leftOut: ['copied, copied (git@example.com:shop/orders.git orders/), copied (git@example.com:shop/orders.git apps/orders/)'] });
    expect(commitsIn(cloned(repository, root))).toEqual(['o1']);
  });
});

describe('one project under its id', () => {
  it.each([
    ['by a CI that clones over https, its history cut', { repository: 'https://example.com/shop/orders.git' }],
    ['without an address', {}],
  ])('goes on being published %s', (_case, origin) => {
    publish(storeFrom(ORDERS, 'o1'));

    publish(storeFrom(origin, 'o2'));

    expect(commitsIn(cloned(repository, root)).sort()).toEqual(['o1', 'o2']);
  });

  it.each([
    ['of the project', 'git@github.com:shop/orders.git', true],
    ['the repository holds', ORDERS.repository!, true],
    ['mistyped, of neither', 'git@github.com:shop/ordres.git', false],
  ])('is published once a person gives an address %s, and by no other', (_case, address, isAccepted) => {
    publish(storeFrom(ORDERS, 'o1'));
    const machine = storeFrom({ ...ORDERS, repository: 'git@github.com:shop/orders.git' }, 'o2');
    const publishing = () => publishToHub({ url: repository, descriptor: shop, projects: ['copied'], store: machine, sameProject: { id: 'copied', address } }, gitWithoutPrompt);

    if (isAccepted) publishing();
    else expect(publishing).toThrow(HubRefused);

    expect(commitsIn(cloned(repository, root)).sort()).toEqual(isAccepted ? ['o1', 'o2'] : ['o1']);
  });

  it('is published from another address once a person said it is the same, and by a CI from then on', () => {
    const moved: ProjectOrigin = { ...ORDERS, repository: 'git@github.com:shop/orders.git' };
    publish(storeFrom(ORDERS, 'o1'));
    expect(() => publish(storeFrom(moved, 'o2'))).toThrow(HubRefused);
    const machine = storeFrom(moved, 'o2');
    machine.acceptOrigin('copied', { repository: ORDERS.repository! });

    publish(machine);
    publish(storeFrom({ repository: 'https://github.com/shop/orders.git' }, 'o3'));

    expect(commitsIn(cloned(repository, root)).sort()).toEqual(['o1', 'o2', 'o3']);
  });
});
