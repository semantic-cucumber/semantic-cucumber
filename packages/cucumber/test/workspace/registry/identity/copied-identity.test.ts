import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { runHistory } from '../../../../src/entry-points/cli/commands/history-command';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { railViewOf } from '../../../../src/report/pages/shared/rail/rail-view';
import { ProjectStore } from '../../../../src/workspace/history/project-store';
import { RunRepository } from '../../../../src/workspace/history/run-repository';
import { projectHistoryView } from '../../../../src/workspace/history/trends/project-history-view';
import { choicesAmong } from '../../../../src/workspace/registry/applications/project-choices';
import { projectAtAnotherAddress } from '../../../../src/workspace/registry/identity/copied-identity';
import { ProjectRegistry } from '../../../../src/workspace/registry/project-registry';
import { refuseCopiedIdentity } from '../../../../src/workspace/sharing/hub-target';
import { HubRefused } from '../../../../src/workspace/sharing/hub-refused';
import { snapshot } from '../../history/history-fixtures';

const ID = 'k3v9x2mq4tza';

let home: string;
let store: ProjectStore;

beforeEach(() => {
  home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'copied-identity-')));
  store = new ProjectStore(path.join(home, 'store'));
});

/** A project of a repository of its own, whose file bears the id every one here has. */
function projectOf(repository: string, name: string) {
  const folder = path.join(home, name);
  fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder, 'semantic-cucumber.json'), JSON.stringify({ project: { id: ID, name } }));
  return { path: folder, name: `@shop/${name.toLowerCase()}`, roots: [startRepository(folder, repository)], repository };
}

function startRepository(folder: string, address: string): string {
  const git = (...args: string[]) => execFileSync('git', ['-C', folder, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { encoding: 'utf8' }).trim();
  git('init', '--quiet');
  git('remote', 'add', 'origin', address);
  git('commit', '--quiet', '--allow-empty', '-m', `the first of ${folder}`);
  return git('rev-parse', 'HEAD');
}

function historyOf({ roots, repository, pathInRepository }: ReturnType<typeof projectOf> & { readonly pathInRepository?: string }): void {
  store.describe({ id: ID, name: 'Orders', roots, repository, ...(pathInRepository === undefined ? {} : { pathInRepository }) });
  store.history.record(ID, snapshot({ at: '2026-12-01T10:00:00.000Z' }, { commit: 'o1', branch: 'main' }));
  const model = path.join(home, 'model.json');
  fs.writeFileSync(model, '{}');
  store.keepLatest(ID, 'main', { model, at: new Date('2026-12-01T10:00:00.000Z') });
}

describe('a project that bears the id of a project of another repository', () => {
  it('shows none of the runs of that project, which goes on showing them', () => {
    const [orders, billing] = [projectOf('git@example.com:shop/orders.git', 'Orders'), projectOf('git@example.com:shop/billing.git', 'Billing')];
    historyOf(orders);
    const [runsOfOrders, runsOfBilling] = [RunRepository.ofClone(orders, undefined, store), RunRepository.ofClone(billing, undefined, store)];

    expect([runsOfOrders.runs().length, runsOfBilling.runs().length]).toEqual([1, 0]);
    expect([runsOfOrders.referenceDate(), runsOfBilling.referenceDate()]).toEqual([new Date('2026-12-01T10:00:00.000Z'), undefined]);
    expect(projectHistoryView(store.history, billing, () => null, new Date('2026-12-02T10:00:00.000Z'), runsOfBilling)).toBeUndefined();
  });

  it('is not published, nor is its past rebuilt into that history', () => {
    const [orders, billing] = [projectOf('git@example.com:shop/orders.git', 'Orders'), projectOf('git@example.com:shop/billing.git', 'Billing')];
    historyOf(orders);

    expect(() => refuseCopiedIdentity([orders], store)).not.toThrow();
    expect(() => refuseCopiedIdentity([orders, billing], store)).toThrow(new HubRefused('other-address', `${ID}, Orders (${orders.repository}), ${billing.path} (${billing.repository})`));

    const said: string[] = [];
    const console = { out: (line: string) => void said.push(line), err: (line: string) => void said.push(line) };
    const place = { root: billing.path, features: 'features', steps: 'steps' };
    const code = runHistory(['backfill'], console, { translate: createTranslator(CATALOGS.en, 'en'), history: store.history, newer: undefined, project: billing, isAtAnotherAddress: true, place: place as never, git: () => null, analyse: () => ({}) as never, measuredBy: () => ({}) as never, now: new Date() });
    expect(code).toBe(2);
    expect(said.join()).toContain('another git address');
  });

  it('is a project of its own in the list and in the rail, not a clone', () => {
    const [orders, billing] = [projectOf('git@example.com:shop/orders.git', 'Orders'), projectOf('git@example.com:shop/billing.git', 'Billing')];
    const registry = new ProjectRegistry(path.join(home, 'projects.json'));
    [orders, billing].forEach(({ path: folder, name }, index) => registry.record({ path: folder, name, at: new Date(index) }));

    expect(registry.byProject().map(({ name, clones }) => [name, clones.length]).sort()).toEqual([['Billing', 1], ['Orders', 1]]);
    expect(railViewOf(choicesAmong(registry.list(), undefined), 'en').groups.flatMap(({ projects }) => projects.map(({ name, clones }) => [name, clones.length])).sort()).toEqual([['Billing', 0], ['Orders', 0]]);
  });
});

describe('an origin first read when git could not tell it all', () => {
  it('is read again, so that a copy is known as one once its repository is there', () => {
    const orders = projectOf('git@example.com:shop/orders.git', 'Orders');
    historyOf(orders);
    const billing = path.join(home, 'Billing');
    fs.mkdirSync(billing);
    fs.writeFileSync(path.join(billing, 'semantic-cucumber.json'), JSON.stringify({ project: { id: ID, name: 'Billing' } }));
    expect(projectAtAnotherAddress(store, { path: billing, name: 'billing' })).toBeUndefined();

    startRepository(billing, 'git@example.com:shop/billing.git');

    expect(projectAtAnotherAddress(store, { path: billing, name: 'billing' })).toMatchObject({ name: 'Orders' });
  });
});
