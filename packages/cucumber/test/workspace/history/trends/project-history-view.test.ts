import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { HistoryDirectory } from '../../../../src/workspace/history/history-directory';
import { pointChanges, projectHistoryView } from '../../../../src/workspace/history/trends/project-history-view';
import { ProjectStore } from '../../../../src/workspace/history/project-store';
import { RunRepository } from '../../../../src/workspace/history/run-repository';
import type { ProjectSnapshot } from '../../../../src/workspace/history/trends/project-snapshot';
import { snapshot } from '../history-fixtures';

const now = new Date('2026-10-17T12:00:00Z');
const at = (day: number): string => `2026-10-${String(day).padStart(2, '0')}T10:00:00.000Z`;
const onMain = (args: readonly string[]): string | null => (args.includes('--abbrev-ref') ? 'main' : null);

// Inventory played on two stacks, the second filtered to 3 scenarios of 13.
function inventory(played: readonly (readonly [number, string, number, string?])[] = [[10, 'mysql', 9], [11, 'postgres', 1, '@migrated'], [12, 'mysql', 10], [13, 'postgres', 1, '@migrated']]): { history: HistoryDirectory; store: ProjectStore; project: { path: string; name: string } } {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'inventory-'));
  fs.writeFileSync(path.join(folder, 'semantic-cucumber.json'), JSON.stringify({ stacks: { mysql: { vars: {} }, postgres: { vars: {}, tags: '@migrated' } }, defaultStack: 'mysql' }));
  const store = new ProjectStore(fs.mkdtempSync(path.join(os.tmpdir(), 'history-')));
  const history = store.history;
  const point = (day: number, stack: string, covered: number, stackTags?: string): ProjectSnapshot =>
    snapshot({ at: at(day), stack, ...(stackTags !== undefined ? { stackTags } : {}), measures: { scenarios: 13, cases: { covered, total: 13 }, semanticPercent: 80 } }, { commit: `c${day}` });
  for (const [day, stack, covered, tags] of played) {
    history.record('demo-shop-inventory', point(day, stack, covered, tags));
  }
  return { history, store, project: { path: folder, name: '@demo-shop/inventory' } };
}

describe('what a project has recorded of its history', () => {
  it('counts the runs of the curve its home reads, and says from when', () => {
    const { history, store, project } = inventory();

    expect(projectHistoryView(history, project, onMain, now, new RunRepository(project, store, undefined))?.recorded).toEqual({ runs: 2, since: at(10) });
  });

  it('tells a single run, though no curve can be drawn of it', () => {
    const { history, store, project } = inventory([[10, 'mysql', 9]]);

    expect(projectHistoryView(history, project, onMain, now, new RunRepository(project, store, undefined))?.recorded).toEqual({ runs: 1, since: at(10) });
  });
});

describe('the history of a project played on several stacks', () => {
  it('moves the home gauges along its default stack only', () => {
    const { history, store, project } = inventory();

    expect(projectHistoryView(history, project, onMain, now, new RunRepository(project, store, undefined))?.trends?.gauges.cases).toEqual({ values: [69.2, 76.9], change: 7.7, from: at(10) });
  });

  it('offers each stack its own curve, the filtered one saying so', () => {
    const { history, store, project } = inventory();

    const tracks = projectHistoryView(history, project, onMain, now, new RunRepository(project, store, undefined))?.panel?.tracks;

    expect(tracks?.map(({ name, filter }) => ({ name, filter }))).toEqual([
      { name: 'main', filter: undefined },
      { name: 'main · postgres', filter: '@migrated' },
    ]);
  });

  it('tells the server home the curve of its default stack', () => {
    const { store, project } = inventory();

    expect(new RunRepository(project, store, undefined).curve().map((line) => line.stack)).toEqual(['mysql', 'mysql']);
  });

  it('finds a point on the curve of another stack by its name', () => {
    const { history, store, project } = inventory();

    const changes = pointChanges(history, project, new RunRepository(project, store, undefined), { track: 'main · postgres', at: at(11) }, { track: 'main', at: at(12) });

    expect(changes.length).toBeGreaterThan(0);
  });

  it('draws nothing on the home of a project whose runs show no branch, rather than the branch checked out', () => {
    const store = new ProjectStore(fs.mkdtempSync(path.join(os.tmpdir(), 'history-')));
    const project = { path: fs.mkdtempSync(path.join(os.tmpdir(), 'clone-')), name: 'shop' };
    store.history.record('shop', snapshot({ at: at(10), measures: { scenarios: 2, cases: { covered: 2, total: 10 }, semanticPercent: 80 } }, { commit: 'f1', branch: 'main' }));
    store.history.record('shop', snapshot({ at: at(12), measures: { scenarios: 2, cases: { covered: 4, total: 10 }, semanticPercent: 80 } }, { commit: 'f2', branch: 'main' }));
    const kept = fs.mkdtempSync(path.join(os.tmpdir(), 'kept-'));
    for (const file of ['model.json', 'run.json']) fs.writeFileSync(path.join(kept, file), '{}');
    store.keepLatest('shop', 'feat/x', { model: path.join(kept, 'model.json'), run: path.join(kept, 'run.json') });
    const runs = new RunRepository(project, store, undefined);

    expect(runs.shown().track).toBeUndefined();
    expect(projectHistoryView(store.history, project, onMain, now, runs)).toBeUndefined();
  });
});

