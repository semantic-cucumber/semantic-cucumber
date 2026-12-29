import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ProjectStore } from '../../../../../src/workspace/history/project-store';
import { ProjectRegistry } from '../../../../../src/workspace/registry/project-registry';
import { RunRepository } from '../../../../../src/workspace/history/run-repository';
import { machineReferenceDatesOf, partialBannerOf } from '../../../../../src/report/pages/run-report/document/reference-report';

function cloneRun(played: number, total: number, endedAt = Date.now()): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reference-'));
  const keys = Array.from({ length: total }, (_, index) => `f.feature:${index + 1}|s${index}`);
  fs.writeFileSync(path.join(dir, 'semantic-exec.json'), JSON.stringify({ version: 1, runs: [] }));
  fs.writeFileSync(path.join(dir, 'shop.model.json'), JSON.stringify({ scenarios: keys.map((key) => ({ key })), execution: { suitePlayed: played < total ? 'part' : 'whole', summary: { endedAt }, byScenario: Object.fromEntries(keys.slice(0, played).map((key) => [key, {}])) } }));
  return path.join(dir, 'semantic-exec.json');
}

describe('the banner of the report a run just wrote', () => {
  it('says a run that played part of the suite is partial', () => {
    const banner = partialBannerOf(RunRepository.ofClone({ name: 'shop', path: os.tmpdir() }, cloneRun(3, 211), undefined));

    expect(banner).toMatchObject({ played: 3, total: 211 });
  });

  it('says nothing of a run of the whole suite', () => {
    expect(partialBannerOf(RunRepository.ofClone({ name: 'shop', path: os.tmpdir() }, cloneRun(211, 211), undefined))).toBeUndefined();
  });

  it('says a partial run is partial though a complete run was kept after it', () => {
    const playedAt = new Date('2026-10-24T19:28:00Z');
    const runFile = cloneRun(3, 211, playedAt.getTime());
    fs.utimesSync(runFile, playedAt, playedAt);
    const store = new ProjectStore(fs.mkdtempSync(path.join(os.tmpdir(), 'reference-store-')));
    const complete = cloneRun(211, 211);
    store.keepLatest('shop', 'main', { model: path.join(path.dirname(complete), 'shop.model.json'), at: new Date('2026-10-24T21:05:00Z') });

    expect(partialBannerOf(RunRepository.ofClone({ name: 'shop', path: os.tmpdir() }, runFile, store))).toMatchObject({ played: 3, total: 211 });
  });
});

describe('the last run of a project whose folder is missing', () => {
  it('is read under the id the registry kept, never as the run of a namesake that declares none', () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'reference-missing-'));
    const access = { file: path.join(home, 'projects.json'), env: {} };
    const unplugged = { path: path.join(home, 'unplugged', 'orders'), name: '@shop/orders', lastUsed: '2026-12-01T10:00:00.000Z' };
    fs.writeFileSync(access.file, JSON.stringify({ format: 2, projects: [{ id: 'k3v9x2mq4tza', name: 'Commandes', clones: [unplugged] }] }));
    const store = new ProjectStore(path.join(home, 'store'));
    const keepRunOf = (id: string, at: string) => store.keepLatest(id, 'main', { model: path.join(path.dirname(cloneRun(1, 1, Date.parse(at))), 'shop.model.json'), at: new Date(at) });
    keepRunOf('k3v9x2mq4tza', '2026-12-01T10:00:00.000Z');
    keepRunOf('shop-orders', '2026-12-20T10:00:00.000Z');

    const [missing] = new ProjectRegistry(access.file).missing();

    expect(machineReferenceDatesOf(access)(missing!)).toEqual(new Date('2026-12-01T10:00:00.000Z'));
  });
});
