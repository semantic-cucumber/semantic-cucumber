import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { planWayVariants, scenariosInPlan, renameScenario, scenariosOf, writeWayVariants } from '../../../src/configuration/project/way-variants';

const FEATURE = `Feature: Tasks

  Background:
    Given the member is signed in

  Scenario: Open the board
    When the member opens the tasks board
    Then the board shows 3 tasks

  Scenario Outline: Open task <id>
    When the member opens task <id>

    Examples:
      | id |
      | 1  |
      | 2  |

  Rule: Admin
    Scenario: Open the admin area
      When the member opens the admin area
`;

const opensTheBoard = { ways: ['the Tâches tab'], matches: (text: string) => text === 'the member opens the tasks board' };

describe('scenariosOf', () => {
  it('returns each scenario at its line with the steps it plays, background included', () => {
    expect(scenariosOf('tasks.feature', FEATURE)[0]).toEqual({
      uri: 'tasks.feature',
      line: 6,
      steps: ['the member is signed in', 'the member opens the tasks board', 'the board shows 3 tasks'],
    });
  });

  it('gathers the examples of a scenario outline under its line', () => {
    expect(scenariosOf('tasks.feature', FEATURE)[1]).toEqual({
      uri: 'tasks.feature',
      line: 10,
      steps: ['the member is signed in', 'the member opens task 1', 'the member opens task 2'],
    });
  });

  it('also reads the scenarios placed under a rule', () => {
    expect(scenariosOf('tasks.feature', FEATURE).map((scenario) => scenario.line)).toEqual([6, 10, 19]);
  });
});

describe('scenariosInPlan', () => {
  const scenarios = scenariosOf('tasks.feature', FEATURE);

  it('keeps only the scenarios planned for the run', () => {
    expect(scenariosInPlan(scenarios, [{ uri: 'tasks.feature', line: 19 }]).map((scenario) => scenario.line)).toEqual([19]);
  });

  it('recognises a scenario outline by the line of one of its examples', () => {
    expect(scenariosInPlan(scenarios, [{ uri: 'tasks.feature', line: 16 }]).map((scenario) => scenario.line)).toEqual([10]);
  });

  it('does not mix up two files', () => {
    expect(scenariosInPlan(scenarios, [{ uri: 'other.feature', line: 6 }])).toEqual([]);
  });
});

describe('planWayVariants', () => {
  it('adds one variant per alternative way, only to the scenarios that use the step', () => {
    expect(planWayVariants(scenariosOf('tasks.feature', FEATURE), [opensTheBoard])).toEqual([
      { uri: 'tasks.feature', line: 6, way: 'the Tâches tab' },
    ]);
  });

  it('gives a variant to each of the other ways', () => {
    const twoWays = { ...opensTheBoard, ways: ['the Tâches tab', 'the home link'] };

    expect(planWayVariants(scenariosOf('tasks.feature', FEATURE), [twoWays]).map((variant) => variant.way)).toEqual([
      'the Tâches tab',
      'the home link',
    ]);
  });

  it('adds up the ways of two steps rather than crossing them', () => {
    const scenario = { uri: 'a.feature', line: 3, steps: ['opens the board', 'opens the list'] };
    const board = { ways: ['tab A', 'link A'], matches: (text: string) => text === 'opens the board' };
    const list = { ways: ['tab B'], matches: (text: string) => text === 'opens the list' };

    expect(planWayVariants([scenario], [board, list])).toHaveLength(3);
  });

  it('plays a single variant for a label two steps share', () => {
    const scenario = { uri: 'a.feature', line: 3, steps: ['opens the board', 'opens the list'] };
    const board = { ways: ['the direct URL'], matches: (text: string) => text === 'opens the board' };
    const list = { ways: ['the direct URL'], matches: (text: string) => text === 'opens the list' };

    expect(planWayVariants([scenario], [board, list])).toEqual([{ uri: 'a.feature', line: 3, way: 'the direct URL' }]);
  });
});

describe('the two plans', () => {
  const opens = (uri: string, line: number) => ({ uri, line, steps: ['opens the board'] });
  const board = { ways: ['the tab'], matches: (text: string) => text === 'opens the board' };
  const scenarios = [opens('b.feature', 3), opens('a.feature', 9), opens('a.feature', 4)];

  it('coverage, the default: each other way once, in the first scenario of the corpus that uses the step', () => {
    expect(planWayVariants(scenarios, [board])).toEqual([{ uri: 'a.feature', line: 4, way: 'the tab' }]);
  });

  it('exhaustive: each other way in each scenario that uses the step, in corpus order', () => {
    expect(planWayVariants(scenarios, [board], 'exhaustive').map((variant) => `${variant.uri}:${variant.line}`)).toEqual([
      'a.feature:4',
      'a.feature:9',
      'b.feature:3',
    ]);
  });

  it('coverage picks the scenario of each step separately', () => {
    const list = { ways: ['the menu'], matches: (text: string) => text === 'opens the list' };
    const listing = { uri: 'a.feature', line: 20, steps: ['opens the list'] };

    expect(planWayVariants([...scenarios, listing], [board, list])).toEqual([
      { uri: 'a.feature', line: 4, way: 'the tab' },
      { uri: 'a.feature', line: 20, way: 'the menu' },
    ]);
  });
});

describe('renameScenario', () => {
  it('renames only the targeted scenario, keeping indentation and keyword', () => {
    const renamed = renameScenario(FEATURE, 6, 'the Tâches tab').split('\n');

    expect(renamed[5]).toBe('  Scenario: Open the board · via the Tâches tab');
    expect(renamed.filter((line, index) => line !== FEATURE.split('\n')[index])).toHaveLength(1);
  });

  it('renames the template of a scenario outline, hence each of its examples', () => {
    expect(renameScenario(FEATURE, 10, 'the list').split('\n')[9]).toBe('  Scenario Outline: Open task <id> · via the list');
  });

  it('refuses a line that holds no scenario', () => {
    expect(() => renameScenario(FEATURE, 2, 'x')).toThrow(/No scenario at line 2/);
  });
});

describe('writeWayVariants', () => {
  let directory: string | undefined;
  afterEach(() => {
    if (directory !== undefined) fs.rmSync(directory, { recursive: true, force: true });
  });

  it('writes one feature per variant under its original folder and name, and returns the location to play', () => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-ways-'));
    const variants = [
      { uri: 'features/tasks/tasks.feature', line: 6, way: 'the Tâches tab' },
      { uri: 'features/tasks/tasks.feature', line: 6, way: 'the home link' },
    ];

    const located = writeWayVariants(variants, () => FEATURE, directory);

    expect(located).toEqual([
      `${path.join(directory, '0', 'tasks', 'tasks.feature')}:6`,
      `${path.join(directory, '1', 'tasks', 'tasks.feature')}:6`,
    ]);
    expect(fs.readFileSync(path.join(directory, '1', 'tasks', 'tasks.feature'), 'utf8')).toContain('Open the board · via the home link');
  });
});

describe('the scenario a way is replayed in, when some expect a refusal', () => {
  const opens = (line: number, then: string) => ({ uri: 'a.feature', line, steps: ['opens the board', then] });
  const board = { ways: ['the tab'], matches: (text: string) => text === 'opens the board' };
  const refuses = (scenario: { readonly steps: readonly string[] }) => scenario.steps.includes('is denied');

  it('is the first one expecting none, as a refused When stops before its end', () => {
    expect(planWayVariants([opens(3, 'is denied'), opens(9, 'sees it')], [board], 'coverage', refuses)).toEqual([{ uri: 'a.feature', line: 9, way: 'the tab' }]);
  });

  it('is the first one of the corpus when all expect one', () => {
    expect(planWayVariants([opens(3, 'is denied'), opens(9, 'is denied')], [board], 'coverage', refuses)).toEqual([{ uri: 'a.feature', line: 3, way: 'the tab' }]);
  });
});
