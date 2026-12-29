import { persistedModelOf } from '../../../src/model/facts/run/persisted-model';
import { runFileOf } from '../../../src/model/facts/run/run-file';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALL_STACKS, RunRepository, shownRunsOf } from '../../../src/workspace/history/run-repository';
import { ProjectStore } from '../../../src/workspace/history/project-store';
import { trackLine } from '../../../src/workspace/history/trends/home-trends';
import type { KeptRun } from '../../../src/workspace/history/branches/kept-runs';
import { snapshot } from './history-fixtures';
import { frozenFactsOf } from '../../../src/model/facts/run/frozen-model';
import { modelFileName } from '../../../src/configuration/project/reports-layout';
import { oneAct, passedRunOf, severalWhenSuite } from '../../model/judgements/project/run/several-when-suite';

const folder = (): string => fs.mkdtempSync(path.join(os.tmpdir(), 'runs-'));

/** A run's files, its model knowing `total` scenarios of which it played `played`, and what the run says it played of the suite. */
function runFiles(played: number, total: number, at: Date, said: 'whole' | 'narrowerStack' | 'part' = played < total ? 'part' : 'whole'): { model: string; run: string } {
  const dir = folder();
  const keys = Array.from({ length: total }, (_, index) => `f.feature:${index + 1}|s${index}`);
  const model = { scenarios: keys.map((key) => ({ key })), execution: { suitePlayed: said, summary: { endedAt: at.getTime() }, byScenario: Object.fromEntries(keys.slice(0, played).map((key) => [key, {}])) } };
  const files = { model: path.join(dir, 'shop.model.json'), run: path.join(dir, 'semantic-exec.json') };
  fs.writeFileSync(files.model, JSON.stringify(model));
  fs.writeFileSync(files.run, '[]');
  fs.utimesSync(files.run, at, at);
  return files;
}

/** The same run, as the store keeps it. */
function keptRun(played: number, total: number, at: Date): KeptRun {
  return { model: runFiles(played, total, at).model, at };
}

const evening = new Date('2026-10-24T19:28:00Z');
const later = new Date('2026-10-24T21:05:00Z');

describe('the runs a project shows', () => {
  it('shows its last run when it played the whole suite', () => {
    const last = runFiles(211, 211, later);

    expect(shownRunsOf(last, undefined)).toEqual({ complete: last });
  });

  it('shows the last complete run the store kept, and tells the partial one played since', () => {
    const last = runFiles(3, 211, later);
    const kept = { ...runFiles(211, 211, evening), at: evening };

    expect(shownRunsOf(last, kept)).toEqual({ complete: kept, partial: { files: last, played: { played: 3, total: 211 }, at: later } });
  });

  it('shows as whole a run that says so, though the analysis knows scenarios the project never plays', () => {
    const last = runFiles(209, 211, later, 'whole');

    expect(shownRunsOf(last, undefined)).toEqual({ complete: last });
  });

  it('shows as partial the run of a stack narrower than the default one, though it played every scenario the analysis knows', () => {
    const last = runFiles(211, 211, later, 'narrowerStack');

    expect(shownRunsOf(last, undefined)).toEqual({ partial: { files: last, played: { played: 211, total: 211 }, at: later } });
  });

  it('shows the last complete run the store kept, beside a run of the whole suite Cucumber stopped before some scenarios', () => {
    const last = runFiles(211, 211, later, 'whole');
    const model = JSON.parse(fs.readFileSync(last.model, 'utf8')) as { execution: { byScenario: Record<string, unknown> } };
    model.execution.byScenario['f.feature:211|s210'] = { status: 'skipped', notStarted: true };
    fs.writeFileSync(last.model, JSON.stringify(model));
    fs.utimesSync(last.run, later, later);
    const kept = { ...runFiles(211, 211, evening), at: evening };

    expect(shownRunsOf(last, kept)).toEqual({ complete: kept, partial: { files: last, played: { played: 211, total: 211 }, interrupted: { started: 210, total: 211 }, at: later } });
  });

  it('shows a partial run alone when no complete one was ever kept', () => {
    const last = runFiles(3, 211, later);

    expect(shownRunsOf(last, undefined)).toEqual({ partial: { files: last, played: { played: 3, total: 211 }, at: later } });
  });

  it('takes a run the store kept for complete, though its stack plays part of the suite', () => {
    const last = runFiles(13, 211, later);
    const kept = { ...runFiles(13, 211, later), at: later };

    expect(shownRunsOf(last, kept)).toEqual({ complete: last });
  });

  it('takes a run narrowed inside the suite reports for partial, though the suite model it kept played everything', () => {
    const last = runFiles(211, 211, evening);
    const runs = [1, 2, 3].map((line) => ({ feature: 'f.feature', scenario: `s${line}`, line, status: 'passed', durationMs: 1, endedAt: later.getTime() }));
    fs.writeFileSync(last.run, JSON.stringify(runFileOf(runs as never)));
    fs.utimesSync(last.model, evening, evening);
    fs.utimesSync(last.run, later, later);
    const kept = { ...runFiles(211, 211, evening), at: evening };

    expect(shownRunsOf(last, kept)).toEqual({ complete: kept, partial: { files: last, played: { played: 3, total: 211 }, at: later } });
  });

  it('does not tell as more recent a partial run older than the complete one kept', () => {
    const last = runFiles(3, 211, evening);
    const kept = { ...runFiles(211, 211, later), at: later };

    expect(shownRunsOf(last, kept)).toEqual({ complete: kept });
  });

  it('keeps for reference the run kept for its stack over a whole run played since on another stack', () => {
    const last = runFiles(211, 211, later);
    const kept = { ...runFiles(211, 211, evening), at: evening };

    expect(shownRunsOf(last, kept)).toEqual({ complete: kept });
  });

  it('counts once a scenario its partial run played several ways', () => {
    const last = runFiles(1, 3, later);
    const model = JSON.parse(fs.readFileSync(last.model, 'utf8'));
    const key = model.scenarios[0].key;
    fs.writeFileSync(last.model, JSON.stringify({ ...model, execution: { ...model.execution, suitePlayed: 'part', byScenario: { [key]: {}, [`${key} · via the legacy route`]: {} } } }));

    expect(shownRunsOf(last, undefined).partial?.played).toEqual({ played: 1, total: 3 });
  });

  it('without a store, takes the suite model a narrowed run kept for the complete run, dated by it, and tells the narrowed run', () => {
    const last = runFiles(211, 211, evening);
    const runs = [1, 2, 3].map((line) => ({ feature: 'f.feature', scenario: `s${line}`, line, status: 'passed', durationMs: 1, endedAt: later.getTime() }));
    fs.writeFileSync(last.run, JSON.stringify(runFileOf(runs as never)));
    fs.utimesSync(last.model, evening, evening);
    fs.utimesSync(last.run, later, later);

    expect(shownRunsOf(last, undefined)).toEqual({ complete: { ...last, at: evening }, partial: { files: last, played: { played: 3, total: 211 }, at: later } });
  });

  it('counts a scenario with several When in the suite a run that left it out played part of', () => {
    const dir = folder();
    const last = { model: path.join(dir, 'shop.model.json'), run: path.join(dir, 'semantic-exec.json') };
    fs.writeFileSync(last.run, '[]');
    fs.utimesSync(last.run, evening, evening);
    fs.writeFileSync(last.model, JSON.stringify(persistedModelOf(frozenFactsOf('shop', severalWhenSuite, [{ ...passedRunOf(oneAct), suitePlayed: 'part', endedAt: evening.getTime() }]))));

    expect(shownRunsOf(last, undefined).partial?.played).toEqual({ played: 1, total: 2 });
  });

  it('tells interrupted a narrowed run Cucumber stopped before some scenarios, read on the run file it wrote beside the suite model', () => {
    const last = runFiles(211, 211, evening);
    const stopped = (line: number) => (line === 3 ? { status: 'skipped', notStarted: true } : { status: 'passed' });
    const runs = [1, 2, 3].map((line) => ({ feature: 'f.feature', scenario: `s${line - 1}`, line, durationMs: 1, endedAt: later.getTime(), ...stopped(line) }));
    fs.writeFileSync(last.run, JSON.stringify(runFileOf(runs as never)));
    fs.utimesSync(last.model, evening, evening);
    fs.utimesSync(last.run, later, later);

    expect(shownRunsOf(last, undefined)).toEqual({ complete: { ...last, at: evening }, partial: { files: last, played: { played: 3, total: 211 }, interrupted: { started: 2, total: 3 }, at: later } });
  });

  it('counts once a scenario a narrowed run played on two stacks, read on its run file', () => {
    const last = runFiles(211, 211, evening);
    const runs = ['mysql', 'postgres'].flatMap((stack) => [1, 2, 3].map((line) => ({ feature: 'f.feature', scenario: `s${line - 1}`, line, status: 'passed', durationMs: 1, endedAt: later.getTime(), stack })));
    fs.writeFileSync(last.run, JSON.stringify(runFileOf(runs as never)));
    fs.utimesSync(last.model, evening, evening);
    fs.utimesSync(last.run, later, later);

    expect(shownRunsOf(last, undefined).partial?.played).toEqual({ played: 3, total: 211 });
  });

  // A git clone writes its files in the order of their paths: the dates of a run's files say nothing of which run wrote them.
  it('tells the narrowed run of a clone whose suite model got the later date', () => {
    const last = runFiles(211, 211, evening);
    const runs = [1, 2, 3].map((line) => ({ feature: 'f.feature', scenario: `s${line - 1}`, line, status: 'passed', durationMs: 1, endedAt: later.getTime() }));
    fs.writeFileSync(last.run, JSON.stringify(runFileOf(runs as never)));
    fs.utimesSync(last.run, evening, evening);
    fs.utimesSync(last.model, later, later);

    expect(shownRunsOf(last, undefined).partial?.played).toEqual({ played: 3, total: 211 });
  });

  it('tells no partial run beside the whole run of a clone whose run file got the later date', () => {
    const last = runFiles(2, 2, evening);
    const runs = [1, 2].map((line) => ({ feature: 'f.feature', scenario: `s${line - 1}`, line, status: 'passed', durationMs: 1, endedAt: evening.getTime() }));
    fs.writeFileSync(last.run, JSON.stringify(runFileOf(runs as never)));
    fs.utimesSync(last.model, evening, evening);
    fs.utimesSync(last.run, later, later);

    expect(shownRunsOf(last, undefined)).toEqual({ complete: last });
  });

  it('reads the model of a suite whose run file was left by a former version, and counts nothing of that file', () => {
    const last = runFiles(2, 2, evening);
    fs.writeFileSync(last.run, JSON.stringify({ version: 2, runs: [{ feature: 'f.feature', scenario: 's0', line: 1, status: 'passed', durationMs: 1 }] }));
    fs.utimesSync(last.model, evening, evening);
    fs.utimesSync(last.run, later, later);

    expect(shownRunsOf(last, undefined)).toEqual({ complete: last });
  });

  it('tells partial the run whose model holds the analysis alone', () => {
    const last = runFiles(2, 2, evening);
    fs.writeFileSync(last.model, JSON.stringify({ scenarios: [{ key: 'f.feature:1|s0' }, { key: 'f.feature:2|s1' }], execution: null }));
    fs.writeFileSync(last.run, JSON.stringify(runFileOf([{ feature: 'f.feature', scenario: 's0', line: 1, status: 'passed', durationMs: 1, suitePlayed: 'part', endedAt: later.getTime() }] as never)));

    expect(shownRunsOf(last, undefined)).toEqual({ partial: { files: last, played: { played: 1, total: 2 }, at: later } });
  });

  it('dates a run by its last scenario, whatever the order they are written in', () => {
    const last = runFiles(2, 2, evening);
    const ended = [later, evening].map((at, index) => ({ feature: 'f.feature', scenario: `s${index}`, line: index + 1, status: 'passed', durationMs: 1, endedAt: at.getTime(), suitePlayed: 'part' }));
    fs.writeFileSync(last.run, JSON.stringify(runFileOf(ended as never)));

    expect(shownRunsOf(last, undefined).partial?.at).toEqual(later);
  });

  // The last stack of a matrix ends when the matrix does: the same date is not the same run.
  it('keeps for reference the run of the last stack of a matrix that played part of the suite, not the matrix', () => {
    const last = runFiles(2, 3, later, 'part');
    const runs = ['mysql', 'postgres'].flatMap((stack) => [1, 2].map((line) => ({ feature: 'f.feature', scenario: `s${line - 1}`, line, status: 'passed', durationMs: 1, endedAt: later.getTime(), stack })));
    fs.writeFileSync(last.run, JSON.stringify(runFileOf(runs as never)));
    const kept = { ...runFiles(3, 3, later), at: later };

    expect(shownRunsOf(last, kept)).toEqual({ complete: kept });
  });

  it('shows the kept run of a project that never ran here', () => {
    const kept = { ...runFiles(211, 211, evening), at: evening };

    expect(shownRunsOf(undefined, kept)).toEqual({ complete: kept });
  });
});

describe("a project's runs", () => {
  const point = (at: string, branch: string, stack = '') => snapshot({ at, played: { stack } }, { branch, commit: `c-${at}` });

  function project(config?: object): { path: string; name: string } {
    const dir = folder();
    if (config !== undefined) fs.writeFileSync(path.join(dir, 'semantic-cucumber.json'), JSON.stringify(config));
    return { path: dir, name: 'shop' };
  }

  it('lists its complete runs oldest first, for a stack or a branch, and tells its stacks and branches', () => {
    const store = new ProjectStore(folder());
    store.history.record('shop', point('2026-10-07T10:00:00Z', 'main', 'mysql'));
    store.history.record('shop', point('2026-10-05T10:00:00Z', 'main', 'mysql'));
    store.history.record('shop', point('2026-10-06T10:00:00Z', 'main', 'postgres'));
    store.history.record('shop', point('2026-10-08T10:00:00Z', 'feat/x', 'mysql'));
    const runs = new RunRepository(project(), store, undefined);

    expect(runs.runs({ stack: 'mysql' }).map((run) => run.at)).toEqual(['2026-10-05T10:00:00Z', '2026-10-07T10:00:00Z', '2026-10-08T10:00:00Z']);
    expect(runs.runs({ stack: 'mysql', track: 'main' }).map((run) => run.at)).toEqual(['2026-10-05T10:00:00Z', '2026-10-07T10:00:00Z']);
    expect(runs.stacks()).toEqual(['mysql', 'postgres']);
    expect(runs.tracks()).toEqual(['feat/x', 'main']);
  });

  it('reads the runs of a scoped project under its id in the store, not under its name', () => {
    const store = new ProjectStore(folder());
    // '@demo/shop': leading @ dropped, '/' becomes a dash.
    store.history.record('demo-shop', point('2026-10-05T10:00:00Z', 'main'));
    const runs = new RunRepository({ path: folder(), name: '@demo/shop' }, store, undefined);

    expect(runs.runs().map((run) => run.at)).toEqual(['2026-10-05T10:00:00Z']);
  });

  it('keeps a complete run: its point in the history and its files for its stack', () => {
    const store = new ProjectStore(folder());
    const files = keptRun(2, 2, evening);
    const runs = new RunRepository(project(), store, undefined);

    runs.keep(point('2026-10-07T10:00:00Z', 'main', 'postgres'), files);

    expect(runs.runs().map((run) => run.at)).toEqual(['2026-10-07T10:00:00Z']);
    expect(fs.readFileSync(store.latest('shop', 'main', 'postgres')!.model, 'utf8')).toBe(fs.readFileSync(files.model, 'utf8'));
  });

  it('takes for reference the kept run of the stack its pages show, not a narrower one kept since', () => {
    const store = new ProjectStore(folder());
    store.keepLatest('shop', 'main', keptRun(2, 2, evening), 'full');
    store.keepLatest('shop', 'main', keptRun(1, 2, later), 'narrow');
    const runs = new RunRepository(project({ stacks: { full: { vars: {} }, narrow: { vars: {}, tags: '@narrow' } }, defaultStack: 'full' }), store, undefined);

    expect(runs.reference().complete?.at).toEqual(evening);
  });

  it('reads, for a clone, the branch checked out, its gauges and its curve alike, though another branch ran since', () => {
    const store = new ProjectStore(folder());
    store.history.record('shop', snapshot({ at: '2026-10-07T10:00:00Z', measures: { scenarios: 2, cases: { covered: 1, total: 2 }, semanticPercent: 50 } }, { branch: 'main', commit: 'c1' }));
    store.history.record('shop', snapshot({ at: '2026-10-08T10:00:00Z', measures: { scenarios: 2, cases: { covered: 2, total: 2 }, semanticPercent: 50 } }, { branch: 'feat/x', commit: 'c2' }));
    store.keepLatest('shop', 'main', keptRun(2, 2, evening));
    store.keepLatest('shop', 'feat/x', keptRun(2, 2, later));
    const clone = project();
    execFileSync('git', ['init', '-q', '-b', 'main', clone.path]);
    execFileSync('git', ['-C', clone.path, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '--allow-empty', '-m', 'start']);
    const last = runFiles(2, 2, later);
    const runs = RunRepository.ofClone(clone, last.run, store);

    expect(runs.reference().complete?.at).toEqual(evening);
    expect(runs.curve().at(-1)?.at).toBe('2026-10-07T10:00:00Z');
  });

  it('shows a project known from the store only on the stack its description says it plays by default, not a narrower one measured since', () => {
    const store = new ProjectStore(folder());
    store.history.record('shop', point('2026-10-07T10:00:00Z', 'main', 'full'));
    store.history.record('shop', point('2026-10-08T10:00:00Z', 'main', 'narrow'));
    store.keepLatest('shop', 'main', keptRun(2, 2, evening), 'full');
    store.keepLatest('shop', 'main', keptRun(1, 2, later), 'narrow');
    store.describe({ id: 'shop', name: 'shop', defaultStack: 'full' });
    const runs = RunRepository.stored(store.projects()[0]!, store);

    expect(runs.shownStack()).toBe('full');
    expect(runs.reference().complete?.at).toEqual(evening);
    expect(runs.curve().map((run) => run.played.stack)).toEqual(['full']);
  });

  it('reads the runs of a project known from the store only in the folder its id names, whatever it is called', () => {
    const store = new ProjectStore(folder());
    store.history.record('k3v9x2mq4tza', point('2026-10-07T10:00:00Z', 'main', ''));
    store.describe({ id: 'k3v9x2mq4tza', name: 'Orders' });

    expect(RunRepository.stored(store.projects()[0]!, store).runs()).toHaveLength(1);
  });

  it("draws a branch that took main in since it ran from main's points before its own first one, in order", () => {
    const store = new ProjectStore(folder());
    const measure = (at: string, branch: string, semanticPercent: number) => store.history.record('shop', snapshot({ at, measures: { scenarios: 2, semanticPercent } }, { branch, commit: `c-${at}` }));
    measure('2026-10-01T10:00:00Z', 'main', 20);
    measure('2026-10-12T10:00:00Z', 'main', 30);
    measure('2026-10-05T10:00:00Z', 'feat/x', 50);
    measure('2026-10-20T10:00:00Z', 'feat/x', 60);

    const line = trackLine(store.history, 'shop', 'feat/x', '', '2026-10-14T10:00:00Z');

    expect(line.map((point) => [point.at, point.measures.semanticPercent])).toEqual([
      ['2026-10-01T10:00:00Z', 20],
      ['2026-10-05T10:00:00Z', 50],
      ['2026-10-20T10:00:00Z', 60],
    ]);
  });

  it('shows the branch checked out only once it has a run on the stack, not for a copy kept without one', () => {
    const store = new ProjectStore(folder());
    store.history.record('shop', point('2026-10-05T10:00:00Z', 'main'));
    store.keepLatest('shop', 'main', keptRun(2, 2, evening));
    store.keepLatest('shop', 'feat/x', keptRun(2, 2, later));
    const clone = project();
    execFileSync('git', ['init', '-q', '-b', 'feat/x', clone.path]);
    execFileSync('git', ['-C', clone.path, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '--allow-empty', '-m', 'start']);
    const runs = new RunRepository(clone, store, undefined);

    expect(runs.reference().complete?.at).toEqual(evening);
    expect(runs.curve().map((run) => run.revision.branch)).toEqual(['main']);
  });

  it('draws no curve under a copy kept for a branch with no run in the history, rather than the curve of another branch', () => {
    const store = new ProjectStore(folder());
    store.history.record('shop', point('2026-10-05T10:00:00Z', 'main'));
    store.keepLatest('shop', 'feat/x', keptRun(2, 2, later));
    const runs = RunRepository.stored({ id: 'shop', name: 'shop' }, store);

    expect(runs.reference().complete?.at).toEqual(later);
    expect(runs.curve()).toEqual([]);
  });

  it('shows a project known from the store only on its branch last run, whatever repository the process runs in', () => {
    const store = new ProjectStore(folder());
    store.history.record('shop', point('2026-10-10T10:00:00Z', 'main'));
    store.history.record('shop', point('2026-10-20T10:00:00Z', 'feat/x'));
    store.keepLatest('shop', 'main', keptRun(2, 2, evening));
    store.keepLatest('shop', 'feat/x', keptRun(2, 2, later));
    const elsewhere = project().path;
    execFileSync('git', ['init', '-q', '-b', 'main', elsewhere]);
    execFileSync('git', ['-C', elsewhere, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '--allow-empty', '-m', 'start']);
    const before = process.cwd();
    process.chdir(elsewhere);
    try {
      expect(RunRepository.stored({ id: 'shop', name: 'shop' }, store).shown().track).toBe('feat/x');
    } finally {
      process.chdir(before);
    }
  });

  it('takes for reference the kept run of the branch its curve draws, not a more recent one of another branch', () => {
    const store = new ProjectStore(folder());
    store.history.record('shop', point('2026-10-08T10:00:00Z', 'main'));
    store.history.record('shop', point('2026-10-07T10:00:00Z', 'feat/x'));
    store.keepLatest('shop', 'main', keptRun(2, 2, evening));
    store.keepLatest('shop', 'feat/x', keptRun(2, 2, later));
    const runs = new RunRepository(project(), store, undefined);

    expect(runs.reference().complete?.at).toEqual(evening);
  });
});

describe("a project's kept runs, branch by branch", () => {
  const point = (at: string, branch: string, stack: string) => snapshot({ at, played: { stack } }, { branch, commit: `c-${at}` });
  const nights = { main: new Date('2026-11-01T20:00:00Z'), dev: new Date('2026-11-02T20:00:00Z'), feature: new Date('2026-11-03T20:00:00Z') };

  /** A store where main ran on two stacks, dev on postgres only, and feat/x on mysql. */
  function threeBranches(): ProjectStore {
    const store = new ProjectStore(folder());
    const ran = (track: string, stack: string, at: Date) => {
      store.history.record('shop', point(at.toISOString(), track, stack));
      store.keepLatest('shop', track, keptRun(2, 2, at), stack);
    };
    ran('main', 'mysql', nights.main);
    ran('main', 'postgres', nights.main);
    ran('dev', 'postgres', nights.dev);
    ran('feat/x', 'mysql', nights.feature);
    return store;
  }

  function cloneOn(branch: string, others: readonly string[] = []): { path: string; name: string } {
    const dir = folder();
    const git = (...args: string[]) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { stdio: 'ignore' });
    git('init', '-q', '-b', 'main');
    git('commit', '-q', '--allow-empty', '-m', 'start');
    for (const other of others) git('branch', other);
    if (branch !== 'main') git('checkout', '-q', '-b', branch);
    return { path: dir, name: 'shop' };
  }

  it('tells the stacks a run is kept on', () => {
    expect(RunRepository.stored({ id: 'shop', name: 'shop' }, threeBranches()).keptStacks()).toEqual(['mysql', 'postgres']);
  });

  it('shows, on a stack, the branch checked out first though it never ran, then the lasting ones, a branch run on another stack only without its run', () => {
    const runs = new RunRepository(cloneOn('feat/new', ['dev', 'feat/x']), threeBranches(), undefined);

    const { leading, others } = runs.branchRuns('mysql');

    expect(leading.map(({ track, current, run, ranOnOtherStacks }) => ({ track, current, at: run?.at, ranOnOtherStacks }))).toEqual([
      { track: 'feat/new', current: true, at: undefined, ranOnOtherStacks: false },
      { track: 'main', current: false, at: nights.main, ranOnOtherStacks: true },
      { track: 'dev', current: false, at: undefined, ranOnOtherStacks: true },
    ]);
    expect(others.map(({ track, run }) => ({ track, at: run?.at }))).toEqual([{ track: 'feat/x', at: nights.feature }]);
  });

  it('leaves out a branch its repository no longer knows', () => {
    const runs = new RunRepository(cloneOn('main', ['dev']), threeBranches(), undefined);

    expect(runs.branchRuns('mysql').others).toEqual([]);
  });

  it('keeps every branch of a project known from the store only', () => {
    const runs = RunRepository.stored({ id: 'shop', name: 'shop' }, threeBranches());

    const { leading, others } = runs.branchRuns('mysql');

    expect(leading.map((branch) => branch.track)).toEqual(['main', 'dev']);
    expect(others.map((branch) => branch.track)).toEqual(['feat/x']);
  });

  it('folds only the other branches that ran on the stack chosen', () => {
    expect(RunRepository.stored({ id: 'shop', name: 'shop' }, threeBranches()).branchRuns('postgres').others).toEqual([]);
  });

  it('shows and finds the runs of a project that declares no stacks, kept under none', () => {
    const store = new ProjectStore(folder());
    store.history.record('shop', point(nights.main.toISOString(), 'main', ''));
    store.keepLatest('shop', 'main', keptRun(2, 2, nights.main));
    const runs = RunRepository.stored({ id: 'shop', name: 'shop' }, store);

    expect(runs.keptStacks()).toEqual([]);
    expect(runs.branchRuns('').leading.map((branch) => branch.run?.at)).toEqual([nights.main]);
    expect(runs.keptBranchStacks()).toEqual([{ track: 'main', stack: '' }]);
    expect(runs.keptByAddressNames('main', '')).toMatchObject({ track: 'main', stack: '' });
  });

  it('opens, on each stack, the run a branch kept before the stacks were told apart, as its tile shows it', () => {
    const store = threeBranches();
    store.history.record('shop', point(nights.main.toISOString(), 'old', ''));
    store.keepLatest('shop', 'old', keptRun(2, 2, nights.main));
    const runs = RunRepository.stored({ id: 'shop', name: 'shop' }, store);

    expect(runs.branchRuns('mysql').others.map((branch) => branch.track)).toContain('old');
    expect(runs.keptByAddressNames('old', 'mysql')).toMatchObject({ track: 'old', stack: 'mysql' });
    expect(runs.keptBranchStacks().filter(({ track }) => track === 'old')).toEqual([
      { track: 'old', stack: 'mysql' },
      { track: 'old', stack: 'postgres' },
    ]);
  });

  /** The clone's last run, played on these stacks at `at`, every scenario on each: the run a `--stack all` leaves. */
  function cloneRanOn(clone: { path: string }, stacks: readonly string[], at: Date): string {
    const reports = path.join(clone.path, 'reports');
    fs.mkdirSync(reports, { recursive: true });
    const keys = ['f.feature:1|s0', 'f.feature:2|s1'];
    const model = path.join(reports, modelFileName('shop'));
    const run = path.join(reports, 'semantic-exec.json');
    fs.writeFileSync(model, JSON.stringify({ scenarios: keys.map((key) => ({ key })), execution: { summary: { endedAt: at.getTime() }, byScenario: Object.fromEntries(keys.map((key) => [key, {}])) } }));
    fs.writeFileSync(run, JSON.stringify(runFileOf(stacks.flatMap((stack) => [1, 2].map((line) => ({ feature: 'f.feature', scenario: `s${line - 1}`, line, status: 'passed', durationMs: 1, endedAt: at.getTime(), stack }))) as never)));
    fs.utimesSync(run, at, at);
    fs.utimesSync(model, at, at);
    return run;
  }

  it("takes the clone's run on every stack for its branch's run of all stacks, and for the run of reference, each stack keeping its copy", () => {
    const store = threeBranches();
    const clone = cloneOn('feat/x', ['dev']);
    const ended = new Date(nights.feature.getTime() + 20_000);
    const runFile = cloneRanOn(clone, ['mysql', 'postgres'], ended);
    const runs = RunRepository.ofClone(clone, runFile, store);

    expect(runs.reference().complete?.run).toBe(runFile);
    expect(runs.runOfAllStacks()).toMatchObject({ track: 'feat/x', files: { run: runFile, at: ended } });
    expect(runs.keptByAddressNames('feat-x~79b4cc55', ALL_STACKS)?.files.run).toBe(runFile);
    expect(runs.branchRuns('mysql').leading[0]).toMatchObject({ track: 'feat/x', current: true, run: { at: nights.feature } });
    expect(runs.keptByAddressNames('feat-x~79b4cc55', 'mysql')?.files.at).toEqual(nights.feature);
  });

  it("has no run of all stacks when the clone's last run played one stack, or is older than a copy its branch kept since", () => {
    const store = threeBranches();
    const alone = cloneOn('feat/x', ['dev']);
    const elsewhere = cloneOn('dev');
    const later = new Date(nights.feature.getTime() + 20_000);

    expect(RunRepository.ofClone(alone, cloneRanOn(alone, ['postgres'], later), store).runOfAllStacks()).toBeUndefined();
    expect(RunRepository.ofClone(elsewhere, cloneRanOn(elsewhere, ['mysql', 'postgres'], new Date(nights.dev.getTime() - 60_000)), store).runOfAllStacks()).toBeUndefined();
  });

  it("has no run of all stacks when the clone's last run on several stacks played part of the suite", () => {
    const store = threeBranches();
    const clone = cloneOn('feat/x', ['dev']);
    const ended = new Date(nights.feature.getTime() + 20_000);
    const runFile = cloneRanOn(clone, ['mysql', 'postgres'], ended);
    const model = path.join(clone.path, 'reports', modelFileName('shop'));
    const frozen = JSON.parse(fs.readFileSync(model, 'utf8')) as { execution: object };
    fs.writeFileSync(model, JSON.stringify({ ...frozen, execution: { ...frozen.execution, suitePlayed: 'part' } }));
    fs.utimesSync(model, ended, ended);

    expect(RunRepository.ofClone(clone, runFile, store).runOfAllStacks()).toBeUndefined();
  });

  it('finds the run kept for a branch and a stack by the names its address gives them', () => {
    const runs = RunRepository.stored({ id: 'shop', name: 'shop' }, threeBranches());

    expect(runs.keptByAddressNames('feat-x~79b4cc55', 'mysql')).toMatchObject({ track: 'feat/x', stack: 'mysql', files: { at: nights.feature } });
    expect(runs.keptByAddressNames('feat-x~79b4cc55', 'postgres')).toBeUndefined();
    expect(runs.keptByAddressNames('gone', 'mysql')).toBeUndefined();
  });
});
