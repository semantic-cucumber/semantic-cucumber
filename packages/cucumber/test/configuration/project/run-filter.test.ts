import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadSources } from '@cucumber/cucumber/api';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { filterScenariosByTags, historyStackOf, isPartialRun, leavesTheSuiteModel, narrowToPaths, plannedScenarios, selectScenarios, suitePlayedAmong, suitePlayedBy } from '../../../src/configuration/project/run-filter';

// A service half migrated: two scenarios marked, one not, one the suite itself leaves aside.
const FEATURE = `Feature: stock
  @migrated
  Scenario: reserve
    Given a step

  @migrated @orders
  Scenario: release
    Given a step

  Scenario: restock
    Given a step

  @wip
  Scenario: forecast
    Given a step
`;

describe('narrowing a run to the scenarios its stack plays', () => {
  let directory: string;
  const sources = (tagExpression = '') => ({
    defaultDialect: 'en',
    paths: [path.join(directory, '*.feature')],
    names: [],
    tagExpression,
    order: 'defined' as const,
  });

  beforeAll(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'run-filter-'));
    fs.writeFileSync(path.join(directory, 'stock.feature'), FEATURE);
  });
  afterAll(() => fs.rmSync(directory, { recursive: true, force: true }));

  it('plays only the marked scenarios, and says how many of the suite that is', async () => {
    const filtered = await filterScenariosByTags(loadSources, sources(), '@migrated');
    expect(filtered?.played).toBe(2);
    expect(filtered?.declared).toBe(4);
    expect((await loadSources(filtered!.sources)).plan.map((pickle) => pickle.name)).toEqual(['reserve', 'release']);
  });

  it('keeps the suite own filter, and counts the suite without the scenarios it already leaves aside', async () => {
    const filtered = await filterScenariosByTags(loadSources, sources('not @wip'), 'not @migrated');
    expect(filtered?.sources.tagExpression).toBe('(not @wip) and (not @migrated)');
    expect(filtered?.played).toBe(1);
    expect(filtered?.declared).toBe(3);
  });

  it('narrows the stack with a --tags given by hand', async () => {
    const filtered = await filterScenariosByTags(loadSources, sources(), '(@migrated) and (@orders)');
    expect(filtered?.played).toBe(1);
  });

  it('leaves a run without filter as it is', async () => {
    expect(await filterScenariosByTags(loadSources, sources('not @wip'), undefined)).toBeUndefined();
  });
});

describe('choosing what a run plays', () => {
  it('narrows the run to the stack, and to --tags', () => {
    expect(selectScenarios('@migrated', '@orders', false)).toEqual({ filter: '(@migrated) and (@orders)' });
  });

  it('plays everything for a stack without tags', () => {
    expect(selectScenarios(undefined, undefined, false)).toEqual({});
  });

  it('with --all-scenarios, plays the stack without its filter, its expression marking the migrated scenarios', () => {
    expect(selectScenarios('@migrated', undefined, true)).toEqual({ migration: '@migrated' });
  });

  it('with --all-scenarios, still narrows to a --tags given by hand: one domain at a time', () => {
    expect(selectScenarios('@migrated', '@orders', true)).toEqual({ filter: '@orders', migration: '@migrated' });
  });

  it('refuses --all-scenarios on stacks that filter nothing: there would be nothing to classify against', () => {
    expect(() => selectScenarios(undefined, undefined, true)).toThrow(/--all-scenarios/);
  });
});

describe('narrowing a run to the paths given on the command line', () => {
  let directory: string;
  const sources = (paths: string[]) => ({ defaultDialect: 'en', paths, names: [], tagExpression: '', order: 'defined' as const });

  beforeAll(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'run-paths-'));
    fs.writeFileSync(path.join(directory, 'stock.feature'), FEATURE);
    fs.writeFileSync(path.join(directory, 'orders.feature'), 'Feature: orders\n  Scenario: place\n    Given a step\n');
  });
  afterAll(() => fs.rmSync(directory, { recursive: true, force: true }));

  it('plays the given file and counts it against the whole suite', async () => {
    const narrowed = await narrowToPaths(loadSources, sources([path.join(directory, '*.feature')]), [path.join(directory, 'orders.feature')]);

    expect(narrowed).toMatchObject({ played: 1, declared: 5 });
    expect(narrowed?.sources.paths).toEqual([path.join(directory, 'orders.feature')]);
  });

  it('leaves the run whole when no path is given', async () => {
    expect(await narrowToPaths(loadSources, sources([path.join(directory, '*.feature')]), [])).toBeUndefined();
  });

  it('counts no scenario under a tag expression that selects none, so the run stops before raising anything', async () => {
    const none = { ...sources([path.join(directory, '*.feature')]), tagExpression: '@nothing' };

    expect(await plannedScenarios(loadSources, none)).toBe(0);
  });
});

describe('a partial run', () => {
  it('is one narrowed by paths or by --tags', () => {
    expect(isPartialRun(['features/orders'], undefined)).toBe(true);
    expect(isPartialRun([], '@orders')).toBe(true);
  });

  it('is not one played whole, nor one a stack narrows by its own tags, nor a blank --tags', () => {
    expect(isPartialRun([], undefined)).toBe(false);
    expect(isPartialRun([], '  ')).toBe(false);
  });
});

describe('what a run says it played of the suite', () => {
  it('is the whole suite when nothing narrows it', () => {
    expect(suitePlayedBy({ partial: false, narrowed: false })).toBe('whole');
  });

  it('is a part chosen by hand when paths or --tags narrow it, on whatever stack', () => {
    expect(suitePlayedBy({ partial: true, narrowed: true })).toBe('part');
  });

  it('is the share of its stack when the stack alone plays less than the default one', () => {
    expect(suitePlayedBy({ partial: false, narrowed: true })).toBe('narrowerStack');
  });

  it('is left for the formatter to read when a Cucumber profile is given, which may play less than the project does by default', () => {
    expect(suitePlayedBy({ partial: false, narrowed: false, profiled: true })).toBeUndefined();
    expect(suitePlayedBy({ partial: true, narrowed: true, profiled: true })).toBe('part');
  });
});

describe('what a run played of the scenarios the project plays by default', () => {
  const planned = ['features/orders.feature:3', 'features/orders.feature:9'];

  it('is the whole suite when each of them was played', () => {
    expect(suitePlayedAmong(planned, ['features/orders.feature:9', 'features/orders.feature:3'])).toBe('whole');
  });

  it('is a part when one of them was left out', () => {
    expect(suitePlayedAmong(planned, ['features/orders.feature:3'])).toBe('part');
  });

  it('is a part when the project plays none by default: nothing tells the run played them all', () => {
    expect(suitePlayedAmong([], ['features/orders.feature:3'])).toBe('part');
  });
});

describe('the model a partial run writes', () => {
  it('is none where the suite’s model lives: part of the suite must not replace it', () => {
    expect(leavesTheSuiteModel(true, '/work/orders/reports', '/work/orders/reports')).toBe(true);
  });

  it('is its own in a folder of its own, where an IDE reads what the scenario it ran did', () => {
    expect(leavesTheSuiteModel(true, '/work/orders/reports/ide', '/work/orders/reports')).toBe(false);
  });

  it('is the suite’s for a whole run', () => {
    expect(leavesTheSuiteModel(false, '/work/orders/reports', '/work/orders/reports')).toBe(false);
  });
});

describe('the point a run adds to the history', () => {
  it('is none for a partial run, whatever its folder: a scenario run from the IDE moves no curve', () => {
    expect(historyStackOf(true, { label: 'mysql + kafka' })).toBeUndefined();
    expect(historyStackOf(true, undefined)).toBeUndefined();
  });

  it('is on its stack for a whole run, the tags it plays said', () => {
    expect(historyStackOf(false, { label: 'postgres + rabbit', tags: '@migrated' })).toEqual({ label: 'postgres + rabbit', tags: '@migrated' });
  });

  it('is on no stack for a project without stacks', () => {
    expect(historyStackOf(false, undefined)).toEqual({ label: '' });
  });
});
