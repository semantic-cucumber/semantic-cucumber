import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { writeMergedRun } from '../../../../../src/entry-points/cli/run/stacks/matrix-output';
import { forwardedOptionsOf, mergeStackRuns, stackRunArguments, StackPlayer, StackRun } from '../../../../../src/entry-points/cli/run/stacks/run-matrix';
import { readCheckedCommandLine } from '../../../../../src/entry-points/cli/command-line/command-line';
import { RUN_SPECIFICATION, RunOptions } from '../../../../../src/entry-points/cli/run/run-options';
import type { ExitCode } from '../../../../../src/entry-points/cli/exit-code';
import type { ResolvedStack } from '../../../../../src/configuration/project/run-stacks';
import { readRunHeldSystems, writeRunFile } from '../../../../../src/model/facts/run/run-file';
import { ReportsLayout } from '../../../../../src/configuration/project/reports-layout';

const stack = (...names: string[]): ResolvedStack => ({ names, label: names.join(' + '), vars: {} });

describe('playing every stack of the matrix', () => {
  const launched: string[][] = [];
  const launching =
    (codeOf: (args: readonly string[]) => ExitCode = () => 0) =>
    async (args: readonly string[]): Promise<ExitCode> => {
      launched.push([...args]);
      return codeOf(args);
    };
  beforeEach(() => {
    launched.length = 0;
  });

  it('plays the stacks one after the other, each in its own reports directory', async () => {
    const player = new StackPlayer(ReportsLayout.of('/reports'), { allScenarios: false }, () => undefined, launching((args) => (args.includes('postgres,rabbit') ? 1 : 0)));

    const runs = await player.playAll([stack('mysql', 'kafka'), stack('postgres', 'rabbit')]);

    expect(launched.map((args) => args[args.indexOf('--reports') + 1])).toEqual([
      path.join('/reports', 'stacks', 'mysql+kafka'),
      path.join('/reports', 'stacks', 'postgres+rabbit'),
    ]);
    expect(runs.map((run) => run.succeeded)).toEqual([true, false]);
  });

  it('starts a stack only once the previous one is done: two stacks would compete for the same ports', async () => {
    let running = 0;
    let overlapped = false;
    const player = new StackPlayer(ReportsLayout.of('/reports'), { allScenarios: false }, () => undefined, async () => {
      running += 1;
      overlapped ||= running > 1;
      await new Promise((resolve) => setTimeout(resolve, 5));
      running -= 1;
      return 0;
    });

    await player.playAll([stack('a'), stack('b'), stack('c')]);

    expect(overlapped).toBe(false);
  });

  it('plays no other stack once one was interrupted', async () => {
    const played: string[] = [];
    const player = new StackPlayer(ReportsLayout.of('/reports'), { allScenarios: false }, (next) => played.push(next.label), async () => 130);

    const runs = await player.playAll([stack('mysql'), stack('postgres')]);

    expect(played).toEqual(['mysql']);
    expect(runs.map((run) => run.code)).toEqual([130]);
  });

  it('announces each stack with the log its run writes, before playing it', async () => {
    const said: string[] = [];
    const player = new StackPlayer(ReportsLayout.of('/reports'), { allScenarios: false }, (played, log) => said.push(`${played.label} ${log} after ${launched.length}`), launching());

    await player.playAll([stack('mysql')]);

    expect(said).toEqual([`mysql ${path.join('/reports', 'stacks', 'mysql', 'run.log')} after 0`]);
  });
});

describe('a stack whose run cannot even start', () => {
  let directory: string;
  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'stack-start-'));
  });
  afterEach(() => fs.rmSync(directory, { recursive: true, force: true }));

  it('fails, says why in its log, and leaves the next stack to be played', async () => {
    const tried: string[] = [];
    const player = new StackPlayer(ReportsLayout.of(directory), { allScenarios: false }, () => undefined, async (args) => {
      tried.push(args[args.indexOf('--stack') + 1] ?? '');
      if (tried.length === 1) throw new Error('No semantic-cucumber command to start the stack with.');
      return 0;
    });

    const [first, second] = await player.playAll([stack('mysql'), stack('postgres')]);

    expect(tried).toEqual(['mysql', 'postgres']);
    expect(first?.succeeded).toBe(false);
    expect(first?.code).toBe(70);
    expect(first?.log()).toBe('No semantic-cucumber command to start the stack with.');
    expect(second?.succeeded).toBe(true);
  });

  // The run file of the stack's previous run stayed in its folder: yesterday's results were shown as today's.
  it("has played no scenario, whatever its previous run left in its folder", async () => {
    const previous = ReportsLayout.of(directory).stack(['mongo']);
    fs.mkdirSync(previous.folder, { recursive: true });
    writeRunFile(previous.runFile, [{ feature: 'a.feature', scenario: 'played yesterday', line: 3, status: 'passed', durationMs: 1, stack: 'mongo' }]);
    const player = new StackPlayer(ReportsLayout.of(directory), { allScenarios: false }, () => undefined, async () => 1);

    const [mongo] = await player.playAll([stack('mongo')]);

    expect(mongo?.scenarios).toEqual([]);
  });

  it('keeps the log its run wrote, which says why it did not start', async () => {
    const player = new StackPlayer(ReportsLayout.of(directory), { allScenarios: false }, () => undefined, async (_args, log) => {
      fs.mkdirSync(path.dirname(log), { recursive: true });
      fs.writeFileSync(log, 'The mongo container did not start.');
      return 1;
    });

    const [mongo] = await player.playAll([stack('mongo')]);

    expect(mongo?.log()).toBe('The mongo container did not start.');
  });
});

describe('what the run on one stack left', () => {
  let directory: string;
  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'stack-run-'));
  });
  afterEach(() => fs.rmSync(directory, { recursive: true, force: true }));

  it('has played no scenario when its run never wrote its run file', () => {
    expect(StackRun.read(stack('mysql'), ReportsLayout.of(directory), 1).scenarios).toEqual([]);
  });

  it('reads the scenarios its run file holds', () => {
    writeRunFile(path.join(directory, 'semantic-exec.json'), [{ feature: 'a.feature', scenario: 'one', line: 3, status: 'passed', durationMs: 1, stack: 'mysql' }]);

    expect(StackRun.read(stack('mysql'), ReportsLayout.of(directory), 0).scenarios.map((run) => run.scenario)).toEqual(['one']);
  });

  it('knows when a hook failed outside its scenarios', () => {
    writeRunFile(path.join(directory, 'semantic-exec.json'), [{ feature: 'a.feature', scenario: 'one', line: 3, status: 'passed', durationMs: 1, stack: 'mysql' }], { testRunHookFailed: true });

    expect(StackRun.read(stack('mysql'), ReportsLayout.of(directory), 1).testRunHookFailed).toBe(true);
    expect(StackRun.read(stack('mysql'), ReportsLayout.of(path.join(directory, 'never-played')), 1).testRunHookFailed).toBe(false);
  });

  it('says what its run printed, without the trailing blank lines', () => {
    fs.writeFileSync(path.join(directory, 'run.log'), 'The stack is broken.\n\n');

    expect(StackRun.read(stack('mysql'), ReportsLayout.of(directory), 1).log()).toBe('The stack is broken.');
  });
});

describe('the options a run on one stack keeps', () => {
  const options = (...argv: string[]) => new RunOptions(readCheckedCommandLine(argv, RUN_SPECIFICATION));

  it('keeps the root only when the command line gave it', () => {
    expect(forwardedOptionsOf(options('--root', 'test/it'))).toMatchObject({ root: 'test/it' });
    expect(forwardedOptionsOf(options())).not.toHaveProperty('root');
  });

  it('keeps the tags, the profile, --all-scenarios and the paths it was given', () => {
    expect(forwardedOptionsOf(options('--tags', '@smoke', '--profile', 'ci', '--all-scenarios', 'features/ordering'))).toEqual({
      tags: '@smoke',
      profile: 'ci',
      allScenarios: true,
      targets: ['features/ordering'],
    });
  });
});

describe('the command line of the run on one stack', () => {
  it('names its stack and its reports, and writes its report without serving it', () => {
    expect(stackRunArguments(stack('postgres', 'rabbit'), '/r/stacks/postgres+rabbit', { allScenarios: false })).toEqual([
      'run', '--stack', 'postgres,rabbit', '--reports', '/r/stacks/postgres+rabbit', '--no-serve',
    ]);
  });

  it('keeps what the scenarios played depend on: the root, --tags, --all-scenarios', () => {
    expect(stackRunArguments(stack('rabbit'), '/r', { root: 'test/it', tags: '@orders', allScenarios: true })).toEqual([
      'run', '--stack', 'rabbit', '--reports', '/r', '--no-serve', '--root', 'test/it', '--tags', '@orders', '--all-scenarios',
    ]);
  });

  it('keeps the Cucumber profiles the run was given', () => {
    expect(stackRunArguments(stack('rabbit'), '/r', { profile: 'ci,smoke', allScenarios: false })).toEqual([
      'run', '--stack', 'rabbit', '--reports', '/r', '--no-serve', '--profile', 'ci,smoke',
    ]);
  });

  it('keeps the folders the run was restricted to', () => {
    expect(stackRunArguments(stack('rabbit'), '/r', { allScenarios: false, targets: ['features/ordering'] })).toEqual([
      'run', '--stack', 'rabbit', '--reports', '/r', '--no-serve', 'features/ordering',
    ]);
  });
});

describe('merging the runs of every stack', () => {
  let directory: string;
  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'run-matrix-'));
  });
  afterEach(() => fs.rmSync(directory, { recursive: true, force: true }));

  const ranOn = (name: string, status: 'passed' | 'failed') => {
    const reports = path.join(directory, name);
    fs.mkdirSync(reports, { recursive: true });
    writeRunFile(path.join(reports, 'semantic-exec.json'), [{ feature: 'a.feature', scenario: 'one', line: 3, status, durationMs: 1, stack: name }]);
    return StackRun.read(stack(name), ReportsLayout.of(reports), status === 'passed' ? 0 : 1);
  };

  it('keeps every run, each with the stack it played on', () => {
    const { runs } = mergeStackRuns([ranOn('kafka', 'passed'), ranOn('rabbit', 'failed')]);
    expect(runs.map((run) => `${run.stack}:${run.status}`)).toEqual(['kafka:passed', 'rabbit:failed']);
  });

  it('starts with the first of its stacks, and keeps what played them', () => {
    const startedAt = (name: string, at: string) => {
      const reports = path.join(directory, name);
      fs.mkdirSync(reports, { recursive: true });
      writeRunFile(path.join(reports, 'semantic-exec.json'), [], { provenance: { libraryVersion: '1.0.0', startedAt: at } });
      return StackRun.read(stack(name), ReportsLayout.of(reports), 0);
    };

    expect(mergeStackRuns([startedAt('kafka', '2026-11-05T10:01:00.000Z'), startedAt('rabbit', '2026-11-05T10:00:00.000Z')]).provenance).toEqual({ libraryVersion: '1.0.0', startedAt: '2026-11-05T10:00:00.000Z' });
  });

  it('unites what the stacks held, in the merged run file too', () => {
    const holding = (name: string, system: string) => {
      const reports = ReportsLayout.of(path.join(directory, name));
      fs.mkdirSync(path.dirname(reports.runFile), { recursive: true });
      writeRunFile(reports.runFile, [], { heldSystems: { views: [{ system, family: 'database' }], phrases: [] } });
      return StackRun.read(stack(name), reports, 0);
    };
    const merged = ReportsLayout.of(path.join(directory, 'merged'));
    fs.mkdirSync(path.dirname(merged.runFile), { recursive: true });

    writeMergedRun([holding('kafka', 'db:orders'), holding('rabbit', 'db:invoices')], merged);

    expect(readRunHeldSystems(merged.runFile)?.views.map((view) => view.system)).toEqual(['db:orders', 'db:invoices']);
  });

  it('skips a stack whose run left no trace — its environment never came up', () => {
    const { runs } = mergeStackRuns([ranOn('kafka', 'passed'), StackRun.read(stack('rabbit'), ReportsLayout.of(path.join(directory, 'none')), 1)]);
    expect(runs).toHaveLength(1);
  });
});
