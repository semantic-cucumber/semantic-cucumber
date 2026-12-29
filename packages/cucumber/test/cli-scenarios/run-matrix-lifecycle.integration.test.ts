import { afterEach, describe, expect, it } from 'vitest';
import { readRunFile } from '../../src/model/facts/run/run-file';
import { RAISED_AND_TORN_DOWN, SCENARIO_TIMEOUT_MS, ScratchRuns, TAGGED_FEATURE, WAITING_SCENARIO, eventsOf, interruptedRun, journalOf, run } from './run-environment-project';
import type { ScratchProject } from './scratch-project';

const STACK_FEATURE = `Feature: Stack

  Scenario: The stack holds
    Then the stack is sound
`;

const STACK_STEPS = `import { Then } from '@cucumber/cucumber';

Then('the stack is sound', () => {
  if (process.env['BROKEN'] === '1') throw new Error('The stack is broken.');
});
`;

const TWO_STACKS = { mysql: { vars: { DB: 'mysql' } }, postgres: { vars: { DB: 'postgres' } } };

const runs = new ScratchRuns();

afterEach(() => runs.removeAll());

function stacksRaised(project: ScratchProject): string[] {
  return journalOf(project)
    .filter((line) => line.startsWith('up '))
    .map(
      (line) =>
        line
          .split(' ')
          .find((pair) => pair.startsWith('stack='))
          ?.slice('stack='.length) ?? '',
    );
}

function scenarioRunsIn(project: ScratchProject): number {
  return readRunFile(`${project.root}/reports/semantic-exec.json`).length;
}

describe('a run on every stack of the matrix', () => {
  it(
    'plays the stacks one after the other, each raising and tearing down its own environment',
    async () => {
      const project = runs.project({ env: RAISED_AND_TORN_DOWN, stacks: TWO_STACKS });

      const outcome = await run(project, ['--stack', 'all']);

      expect(outcome.exitCode).toBe(0);
      expect(eventsOf(project)).toEqual(['up', 'scenarios', 'down', 'up', 'scenarios', 'down']);
      expect(stacksRaised(project)).toEqual(['mysql', 'postgres']);
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    'says once a key of the configuration that nothing reads, a failing stack showing its log included',
    async () => {
      const project = runs.project(
        { env: RAISED_AND_TORN_DOWN, sequenceTrce: 'trace.ndjson', stacks: { ...TWO_STACKS, postgres: { vars: { DB: 'postgres', BROKEN: '1' } } } },
        { 'features/stack/stack.feature': STACK_FEATURE, 'steps/stack.steps.ts': STACK_STEPS },
      );

      const { stdout, stderr } = await run(project, ['--stack', 'all']);

      expect(`${stdout}${stderr}`.match(/sequenceTrce is not read/g)).toHaveLength(1);
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    "keeps each stack's own run apart, and gathers their scenarios in one run file and one report",
    async () => {
      const project = runs.project({ env: RAISED_AND_TORN_DOWN, stacks: TWO_STACKS });

      await run(project, ['--stack', 'all']);

      expect(project.has('reports/stacks/mysql/run.log')).toBe(true);
      expect(project.has('reports/stacks/postgres/run.log')).toBe(true);
      expect(scenarioRunsIn(project)).toBe(2);
      expect(project.has('reports/semantic-report.html')).toBe(true);
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    'announces the stacks, then each stack and its log, then a row per stack, then the verdict',
    async () => {
      const project = runs.project({ env: RAISED_AND_TORN_DOWN, stacks: TWO_STACKS });

      const outcome = await run(project, ['--stack', 'all']);

      const announced = outcome.stdout.indexOf('Every stack, 2 runs one after the other: mysql · postgres.');
      const mysqlPlayed = outcome.stdout.indexOf('Stack mysql (log: ');
      const postgresPlayed = outcome.stdout.indexOf('Stack postgres (log: ');
      const mysqlRow = outcome.stdout.search(/^ {2}mysql +1 scenario/m);
      const postgresRow = outcome.stdout.search(/^ {2}postgres +1 scenario/m);
      const verdict = outcome.stdout.lastIndexOf('semantic-report.html');
      expect(announced).toBeGreaterThan(-1);
      expect([announced, mysqlPlayed, postgresPlayed, mysqlRow, postgresRow, verdict]).toEqual(
        [announced, mysqlPlayed, postgresPlayed, mysqlRow, postgresRow, verdict].slice().sort((left, right) => left - right),
      );
      expect(mysqlRow).toBeGreaterThan(-1);
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    "shows what a failing stack's own run said, plays the next stack all the same, and exits with 1",
    async () => {
      const project = runs.project(
        { env: RAISED_AND_TORN_DOWN, stacks: { mysql: { vars: { DB: 'mysql', BROKEN: '1' } }, postgres: { vars: { DB: 'postgres' } } } },
        { 'features/stack/stack.feature': STACK_FEATURE, 'steps/stack.steps.ts': STACK_STEPS },
      );

      const outcome = await run(project, ['--stack', 'all']);

      expect(outcome.exitCode).toBe(1);
      expect(stacksRaised(project)).toEqual(['mysql', 'postgres']);
      expect(outcome.stdout).toContain('The stack is broken.');
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    'plays every stack, then exits with the most severe of their codes',
    async () => {
      const project = runs.project(
        {
          env: { ...RAISED_AND_TORN_DOWN, up: 'node env/up-unless-refused.mjs' },
          stacks: { mysql: { vars: { DB: 'mysql', BROKEN: '1' } }, postgres: { vars: { DB: 'postgres', REFUSED: '1' } }, sqlite: { vars: { DB: 'sqlite' } } },
        },
        {
          'features/stack/stack.feature': STACK_FEATURE,
          'steps/stack.steps.ts': STACK_STEPS,
          'env/up-unless-refused.mjs': "import './up.mjs';\nif (process.env['REFUSED'] === '1') process.exitCode = 1;\n",
        },
      );

      const outcome = await run(project, ['--stack', 'all']);

      expect(outcome.exitCode).toBe(3);
      expect(stacksRaised(project)).toEqual(['mysql', 'postgres', 'sqlite']);
    },
    SCENARIO_TIMEOUT_MS,
  );

  it.skipIf(process.platform === 'win32')(
    'interrupted, lets the stack it plays tear its environment down, plays no other, and exits with 130',
    async () => {
      const project = runs.project({ env: RAISED_AND_TORN_DOWN, stacks: TWO_STACKS }, WAITING_SCENARIO);

      const outcome = await interruptedRun(project, 'SIGTERM', ['--stack', 'all']);

      expect(outcome.stderr).toContain('The matrix was interrupted, so it wrote no common report. The report of each stack played is in its folder under reports/stacks.');

      expect(outcome.exitCode).toBe(130);
      expect(eventsOf(project)).toEqual(['up', 'scenarios', 'down']);
    },
    SCENARIO_TIMEOUT_MS,
  );

  it.skipIf(process.platform === 'win32')(
    'interrupted as a stack comes down, plays no other and exits with 130',
    async () => {
      const project = runs.project({ env: { ...RAISED_AND_TORN_DOWN, down: 'node env/slow-down.mjs' }, stacks: TWO_STACKS });

      const outcome = await interruptedRun(project, 'SIGTERM', ['--stack', 'all'], 'down');

      expect(outcome.exitCode).toBe(130);
      expect(eventsOf(project)).toEqual(['up', 'scenarios', 'down']);
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    'starts no stack for a declaration it cannot use, and keeps the last common run',
    async () => {
      const project = runs.project({ env: RAISED_AND_TORN_DOWN, stacks: TWO_STACKS, application: ' ' }, { 'reports/semantic-exec.json': 'the last run' });

      const outcome = await run(project, ['--stack', 'all']);

      expect(outcome.exitCode).toBe(2);
      expect(outcome.stderr.match(/"application" is " "/g)).toHaveLength(1);
      expect(project.has('reports/stacks')).toBe(false);
      expect(project.read('reports/semantic-exec.json')).toBe('the last run');
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    'plays the stacks the matrix lists combined, in one run',
    async () => {
      const project = runs.project({
        env: RAISED_AND_TORN_DOWN,
        stacks: { mysql: { vars: { DB: 'mysql' } }, greeting: { vars: { GREETING: 'hi' } } },
        matrix: [['mysql', 'greeting']],
      });

      const outcome = await run(project, ['--stack', 'all']);

      expect(outcome.exitCode).toBe(0);
      expect(eventsOf(project)).toEqual(['up', 'scenarios', 'down']);
      expect(journalOf(project)[0]).toContain('db=mysql');
      expect(journalOf(project)[0]).toContain('greeting=hi');
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    "hands the scenarios the command line picked to each stack's run",
    async () => {
      const project = runs.project({ env: RAISED_AND_TORN_DOWN, stacks: TWO_STACKS }, { 'features/smoke/smoke.feature': TAGGED_FEATURE });

      const byTags = await run(project, ['--stack', 'all', '--tags', '@smoke']);
      const taggedRuns = scenarioRunsIn(project);
      const byPath = await run(project, ['--stack', 'all', 'features/smoke']);

      expect(byTags.exitCode).toBe(0);
      expect(taggedRuns).toBe(2);
      expect(byPath.exitCode).toBe(0);
      expect(scenarioRunsIn(project)).toBe(2);
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe('a run on every stack refused before anything is raised', () => {
  it.each<{ refused: string; configuration: Readonly<Record<string, unknown>>; args: string[] }>([
    { refused: 'a matrix naming a stack the project does not declare', configuration: { stacks: TWO_STACKS, matrix: [['oracle']] }, args: [] },
    { refused: 'a project that declares no stack', configuration: {}, args: [] },
    { refused: 'a port its server cannot listen on', configuration: { stacks: TWO_STACKS }, args: ['--port', '80'] },
    { refused: 'keeping the environment of every stack', configuration: { stacks: TWO_STACKS }, args: ['--reuse-env'] },
  ])(
    'refuses $refused, exits with 2 and raises nothing',
    async ({ configuration, args }) => {
      const project = runs.project({ env: RAISED_AND_TORN_DOWN, ...configuration });

      const outcome = await run(project, ['--stack', 'all', ...args]);

      expect(outcome.exitCode).toBe(2);
      expect(eventsOf(project)).toEqual([]);
    },
    SCENARIO_TIMEOUT_MS,
  );
});
