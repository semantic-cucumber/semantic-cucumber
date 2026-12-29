import { runFileOf } from '../../../../src/model/facts/run/run-file';
import type { Measurer } from '../../../../src/workspace/history/trends/project-snapshot';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { branchRunGlimpsesOf } from '../../../../src/workspace/history/branches/branch-run-glimpses';
import { ProjectStore } from '../../../../src/workspace/history/project-store';
import { ALL_STACKS, RunRepository } from '../../../../src/workspace/history/run-repository';
import { modelFileName } from '../../../../src/configuration/project/reports-layout';
import { execFileSync } from 'node:child_process';
import { snapshot } from '../history-fixtures';

const folder = (): string => fs.mkdtempSync(path.join(os.tmpdir(), 'branch-runs-'));

/** A run's files, its model telling `passed` of `total` scenarios passed. */
function runFiles(passed: number, total: number): { model: string; run: string } {
  const dir = folder();
  const files = { model: path.join(dir, 'model.json'), run: path.join(dir, 'run.json') };
  fs.writeFileSync(files.model, JSON.stringify({ execution: { summary: { passed, failed: total - passed, pending: 0, skipped: 0, other: 0, total, durationMs: 10 } } }));
  fs.writeFileSync(files.run, '{}');
  return files;
}

const evening = new Date('2026-11-04T20:00:00Z');

function storeWith(runs: readonly { track: string; stack: string; passed: number; measuredBy?: Measurer }[]): ProjectStore {
  const store = new ProjectStore(folder());
  for (const { track, stack, passed, measuredBy } of runs) {
    store.history.record('shop', snapshot({ at: evening.toISOString(), played: { stack }, ...(measuredBy !== undefined ? { measuredBy } : {}) }, { branch: track, commit: `c-${track}-${stack}` }));
    store.keepLatest('shop', track, { ...runFiles(passed, 4), at: evening }, stack);
  }
  return store;
}

describe("what a project's home tells of each branch's run", () => {
  it('reads, stack by stack, the verdict of each run and where its report opens, on the stack its pages show first', () => {
    const store = storeWith([
      { track: 'main', stack: 'mysql', passed: 4 },
      { track: 'feat/x', stack: 'mysql', passed: 3 },
      { track: 'main', stack: 'postgres', passed: 2 },
    ]);
    store.describe({ id: 'shop', name: 'shop', defaultStack: 'postgres' });

    const glimpses = branchRunGlimpsesOf(RunRepository.stored(store.projects()[0]!, store), '/projects/shop/execution');

    expect(glimpses?.shownStack).toBe('postgres');
    expect(glimpses?.stacks.map(({ stack, leading, others }) => ({ stack, leading: leading.map((branch) => [branch.track, branch.run?.tally?.passed, branch.run?.href]), others: others.map((branch) => [branch.track, branch.run?.tally?.passed]) }))).toEqual([
      { stack: 'mysql', leading: [['main', 4, '/projects/shop/execution/main/mysql']], others: [['feat/x', 3]] },
      { stack: 'postgres', leading: [['main', 2, '/projects/shop/execution/main/postgres']], others: [] },
    ]);
    expect(glimpses?.stacks[0]!.leading[0]!.run).toMatchObject({ at: evening, tally: { failingTheRun: 0, failingByStatus: [], total: 4 } });
  });

  it('tells a run the CI played, never the machine of a local one, whose name moves with the network', () => {
    const store = storeWith([
      { track: 'main', stack: 'mysql', passed: 4, measuredBy: { kind: 'ci', id: 'nightly' } },
      { track: 'dev', stack: 'mysql', passed: 4, measuredBy: { kind: 'local', id: 'alice-laptop' } },
      { track: 'test', stack: 'mysql', passed: 4, measuredBy: { kind: 'local', id: 'laptop' } },
    ]);

    const leading = branchRunGlimpsesOf(RunRepository.stored({ id: 'shop', name: 'shop' }, store), '/x/execution')!.stacks[0]!.leading;

    expect(leading.map((branch) => branch.run?.byTheCi)).toEqual(['nightly', undefined, undefined]);
  });

  it("leads with all stacks, the branch checked out alone, when the clone's last run played every stack", () => {
    const store = storeWith([
      { track: 'main', stack: 'mysql', passed: 4 },
      { track: 'feat/x', stack: 'mysql', passed: 4 },
      { track: 'feat/x', stack: 'postgres', passed: 3 },
    ]);
    const clone = fs.mkdtempSync(path.join(os.tmpdir(), 'clone-'));
    const git = (...args: string[]) => execFileSync('git', ['-C', clone, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { stdio: 'ignore' });
    git('init', '-q', '-b', 'main');
    git('commit', '-q', '--allow-empty', '-m', 'start');
    git('checkout', '-q', '-b', 'feat/x');
    const reports = path.join(clone, 'reports');
    fs.mkdirSync(reports);
    const run = path.join(reports, 'semantic-exec.json');
    const model = path.join(reports, modelFileName('shop'));
    const later = new Date(evening.getTime() + 20_000);
    fs.writeFileSync(model, JSON.stringify({ execution: { summary: { passed: 7, failed: 1, pending: 0, skipped: 0, other: 0, total: 8, durationMs: 10, endedAt: later.getTime() } } }));
    fs.writeFileSync(run, JSON.stringify(runFileOf(['mysql', 'postgres'].map((stack) => ({ feature: 'f.feature', scenario: 's', line: 1, status: 'passed', durationMs: 1, endedAt: later.getTime(), stack })) as never)));
    fs.utimesSync(run, later, later);
    fs.utimesSync(model, later, later);

    const glimpses = branchRunGlimpsesOf(RunRepository.ofClone({ name: 'shop', path: clone }, run, store), '/projects/shop/execution');

    expect(glimpses?.shownStack).toBe(ALL_STACKS);
    expect(glimpses?.stacks.map(({ stack }) => stack)).toEqual([ALL_STACKS, 'mysql', 'postgres']);
    expect(glimpses?.stacks[0]).toMatchObject({ leading: [{ track: 'feat/x', current: true, run: { at: later, href: '/projects/shop/execution/feat-x~79b4cc55/all' } }], others: [] });
    expect(glimpses?.stacks[2]!.leading.find((branch) => branch.track === 'feat/x')?.run?.tally?.passed).toBe(3);
  });

  it('tells nothing of a project with no run kept on any branch', () => {
    expect(branchRunGlimpsesOf(RunRepository.stored({ id: 'shop', name: 'shop' }, new ProjectStore(folder())), '/x/execution')).toBeUndefined();
  });
});
