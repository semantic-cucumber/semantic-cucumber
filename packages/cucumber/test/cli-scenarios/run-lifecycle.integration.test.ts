import { afterEach, describe, expect, it } from 'vitest';
import { RUN_STREAM_MARKERS } from '../../src/support/run-stream';
import { everythingPrinted } from './processes';
import {
  ENVIRONMENT_EVENT_MARKER,
  FAILING_FEATURE,
  RAISED_AND_TORN_DOWN,
  SCENARIO_TIMEOUT_MS,
  ScratchRuns,
  TAGGED_FEATURE,
  eventsOf,
  freePort,
  run,
  runInterleaved,
  semanticCucumber,
  upOf,
} from './run-environment-project';
import type { ProjectFiles } from './scratch-project';

const runs = new ScratchRuns();

afterEach(() => runs.removeAll());

describe('a run, from the environment it raises to the verdict it says last', () => {
  it(
    'raises the environment, plays the scenarios, tears the environment down, then says the verdict',
    async () => {
      const project = runs.project({ env: RAISED_AND_TORN_DOWN });

      const outcome = await run(project);

      expect(outcome.exitCode).toBe(0);
      expect(eventsOf(project)).toEqual(['up', 'scenarios', 'down']);
      expect(outcome.stdout.indexOf('Environment down.')).toBeGreaterThan(-1);
      expect(outcome.stdout.indexOf('Environment down.')).toBeLessThan(outcome.stdout.lastIndexOf('semantic-report.html'));
      expect(project.has('reports/semantic-exec.json')).toBe(true);
      expect(project.has('reports/semantic-report.html')).toBe(true);
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    'records how long each phase took once a run has played the whole suite',
    async () => {
      const project = runs.project({ env: RAISED_AND_TORN_DOWN });

      await run(project);

      expect(project.has('reports/.run-timings.json')).toBe(true);
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    'records no phase durations when the run plays part of the suite',
    async () => {
      const project = runs.project({ env: RAISED_AND_TORN_DOWN }, { 'features/smoke/smoke.feature': TAGGED_FEATURE });

      const outcome = await run(project, ['--tags', '@smoke']);

      expect(outcome.exitCode).toBe(0);
      expect(project.has('reports/.run-timings.json')).toBe(false);
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    'tears the environment down and exits with 1 when a scenario fails',
    async () => {
      const project = runs.project({ env: RAISED_AND_TORN_DOWN }, { 'features/ordering/refuse-order.feature': FAILING_FEATURE });

      const outcome = await run(project);

      expect(outcome.exitCode).toBe(1);
      expect(eventsOf(project)).toEqual(['up', 'scenarios', 'down']);
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe('the variables a run hands to its environment', () => {
  it(
    'names a Compose project of its own when the shell exported none',
    async () => {
      const project = runs.project({ env: RAISED_AND_TORN_DOWN });

      await run(project);

      expect(upOf(project)['compose']).not.toBe('-');
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    'keeps the Compose project name the shell exported',
    async () => {
      const project = runs.project({ env: RAISED_AND_TORN_DOWN });

      await run(project, [], { COMPOSE_PROJECT_NAME: 'mine' });

      expect(upOf(project)['compose']).toBe('mine');
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    'names the stack it plays and hands its variables to the environment',
    async () => {
      const project = runs.project({
        env: RAISED_AND_TORN_DOWN,
        stacks: { postgres: { vars: { DB: 'postgres' } } },
      });

      const outcome = await run(project, ['--stack', 'postgres']);

      expect(outcome.exitCode).toBe(0);
      expect(upOf(project)).toMatchObject({
        stack: 'postgres',
        db: 'postgres',
      });
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    'gives the stack the last word, then the shell, then the declared default, and says when the shell won',
    async () => {
      const project = runs.project({
        env: {
          ...RAISED_AND_TORN_DOWN,
          vars: { DB: 'sqlite', GREETING: 'hello' },
        },
        stacks: { postgres: { vars: { DB: 'postgres' } } },
      });

      const outcome = await run(project, ['--stack', 'postgres'], {
        DB: 'mysql',
        GREETING: 'bonjour',
      });

      expect(upOf(project)).toMatchObject({
        db: 'postgres',
        greeting: 'bonjour',
      });
      expect(outcome.stdout).toContain('Taken from the environment rather than semantic-cucumber.json: GREETING');
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe('a run that stops once its environment is up', () => {
  it(
    'blames the run itself, not the command that raised the environment, when playing the scenarios throws',
    async () => {
      const project = runs.project(
        { env: RAISED_AND_TORN_DOWN },
        { 'steps/support/broken.ts': "throw new Error('The support code is broken.');\n" },
      );

      const outcome = await run(project);

      expect(outcome.exitCode).toBe(1);
      expect(eventsOf(project)).toEqual(['up', 'down']);
      expect(everythingPrinted(outcome)).toContain('The support code is broken.');
      expect(everythingPrinted(outcome)).not.toContain('node env/up.mjs');
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe('a run that a BeforeAll of the suite stops before its scenarios', () => {
  const STOPPING_HOOK = `import { BeforeAll } from '@cucumber/cucumber';

BeforeAll(() => {
  if (process.env.STOPS === '1') throw new Error('The broker is unreachable.');
});
`;
  const WRITTEN = ['reports/semantic-exec.json', 'reports/semantic-report.html'];

  it(
    'says why, writes no report of a run that played nothing, and tears the environment down',
    async () => {
      const project = runs.project({ env: RAISED_AND_TORN_DOWN }, { 'steps/support/stopping-hook.ts': STOPPING_HOOK });

      const outcome = await run(project, [], { STOPS: '1' });

      expect(outcome.exitCode).toBe(1);
      expect(eventsOf(project)).toEqual(['up', 'scenarios', 'down']);
      expect(everythingPrinted(outcome)).toContain('The broker is unreachable.');
      expect(WRITTEN.filter((file) => project.has(file))).toEqual([]);
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    'keeps the report of the last run, and does not give its scenarios as those of this one',
    async () => {
      const project = runs.project({ env: RAISED_AND_TORN_DOWN }, { 'steps/support/stopping-hook.ts': STOPPING_HOOK });
      await run(project);
      const before = WRITTEN.map((file) => project.read(file));

      const outcome = await run(project, [], { STOPS: '1' });

      expect(outcome.exitCode).toBe(1);
      expect(WRITTEN.map((file) => project.read(file))).toEqual(before);
      expect(everythingPrinted(outcome)).toContain('The broker is unreachable.');
      expect(everythingPrinted(outcome)).not.toMatch(/scenarios? passed/);
      expect(everythingPrinted(outcome)).not.toContain('semantic-report.html');
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe('a run whose AfterAll fails once its scenarios have passed', () => {
  it(
    'fails, says why, and keeps the report of what it played',
    async () => {
      const project = runs.project(
        { env: RAISED_AND_TORN_DOWN },
        { 'steps/support/closing-hook.ts': "import { AfterAll } from '@cucumber/cucumber';\n\nAfterAll(() => {\n  throw new Error('The pool did not close.');\n});\n" },
      );

      const outcome = await run(project);

      expect(outcome.exitCode).toBe(1);
      expect(everythingPrinted(outcome)).toContain('The pool did not close.');
      expect(everythingPrinted(outcome)).toContain('failed outside its scenarios');
      expect(project.has('reports/semantic-exec.json')).toBe(true);
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe('a run whose environment does not come up', () => {
  it(
    'tears down what up left, names its command and plays nothing when up fails',
    async () => {
      const project = runs.project({
        env: { up: 'node env/failing-up.mjs', down: 'node env/down.mjs' },
      });

      const outcome = await run(project);

      expect(outcome.exitCode).toBe(1);
      expect(eventsOf(project)).toEqual(['up-failed', 'down']);
      expect(everythingPrinted(outcome)).toContain('node env/failing-up.mjs');
      expect(project.has('reports/semantic-exec.json')).toBe(false);
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    'says why the run stopped after the environment is down, as its last lines',
    async () => {
      const project = runs.project({
        env: { up: 'node env/failing-up.mjs', down: 'node env/down.mjs' },
      });

      const printed = await runInterleaved(project);

      expect(printed.indexOf('Environment down.')).toBeGreaterThan(-1);
      expect(printed.lastIndexOf('node env/failing-up.mjs')).toBeGreaterThan(printed.indexOf('Environment down.'));
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    'gives up on a health address that never answers, names it, and tears the environment down',
    async () => {
      const health = `http://127.0.0.1:${await freePort()}/health`;
      const project = runs.project({
        env: { ...RAISED_AND_TORN_DOWN, health, healthTimeoutSeconds: 1 },
      });

      const outcome = await run(project);

      expect(outcome.exitCode).toBe(1);
      expect(eventsOf(project)).toEqual(['up', 'down']);
      expect(everythingPrinted(outcome)).toContain(health);
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    'blames the start command, not the health, when it dies while its health is awaited',
    async () => {
      const health = `http://127.0.0.1:${await freePort()}/health`;
      const project = runs.project({
        env: {
          start: 'node env/dying-start.mjs',
          health,
          healthTimeoutSeconds: 10,
        },
      });

      const outcome = await run(project);

      expect(outcome.exitCode).toBe(1);
      expect(eventsOf(project)).toEqual(['start-died']);
      expect(everythingPrinted(outcome)).toContain('node env/dying-start.mjs');
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    'refuses to start anything when something already answers the health address of its start command',
    async () => {
      const port = await freePort();
      await runs.answeringServer(port);
      const health = `http://127.0.0.1:${port}/health`;
      const project = runs.project({
        env: { start: `node env/server.mjs ${port}`, health },
      });

      const outcome = await run(project);

      expect(outcome.exitCode).toBe(1);
      expect(eventsOf(project)).toEqual([]);
      expect(everythingPrinted(outcome)).toContain(`Something already answers at ${health}`);
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe('a run with a background command', () => {
  it(
    'starts it, waits for its health, plays the scenarios, then stops it',
    async () => {
      const port = await freePort();
      const project = runs.project({
        env: {
          start: `node env/server.mjs ${port}`,
          health: `http://127.0.0.1:${port}/health`,
        },
      });

      const outcome = await run(project);

      expect(outcome.exitCode).toBe(0);
      expect(eventsOf(project)).toEqual(['start', 'scenarios', 'stopped']);
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe('a run refused before anything is raised', () => {
  it.each<{ refused: string; args: string[]; files: ProjectFiles }>([
    {
      refused: 'a stack the project does not declare',
      args: ['--stack', 'oracle'],
      files: {},
    },
    {
      refused: 'tags no scenario carries',
      args: ['--tags', '@nowhere'],
      files: {},
    },
    {
      refused: 'a profile without a Cucumber configuration',
      args: ['--profile', 'ci'],
      files: {},
    },
    {
      refused: "Cucumber's parallel mode",
      args: [],
      files: {
        'cucumber.mjs': "export default { parallel: 2, import: ['steps/**/*.ts'] };\n",
      },
    },
  ])(
    'refuses $refused, exits with 1 and raises nothing',
    async ({ args, files }) => {
      const project = runs.project(
        {
          env: RAISED_AND_TORN_DOWN,
          stacks: { postgres: { vars: { DB: 'postgres' } } },
        },
        files,
      );

      const outcome = await run(project, args);

      expect(outcome.exitCode).toBe(1);
      expect(eventsOf(project)).toEqual([]);
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe('an environment kept between runs', () => {
  it(
    'keeps it with --reuse-env, plays the next run on it, and env down tears it down',
    async () => {
      const project = runs.project({ env: RAISED_AND_TORN_DOWN });

      const first = await run(project, ['--reuse-env']);
      const afterFirst = eventsOf(project);
      const second = await run(project, ['--reuse-env']);
      const afterSecond = eventsOf(project);
      await semanticCucumber(project, ['env', 'down']);

      expect(first.exitCode).toBe(0);
      expect(first.stdout).toContain('Environment kept for the next runs (--reuse-env).');
      expect(afterFirst).toEqual(['up', 'scenarios']);
      expect(second.exitCode).toBe(0);
      expect(afterSecond).toEqual(['up', 'scenarios', 'scenarios']);
      expect(eventsOf(project)).toEqual(['up', 'scenarios', 'scenarios', 'down']);
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe('a run started from the served report', () => {
  it(
    'tells the server how the environment is handled and why the run stopped, as events on its error stream',
    async () => {
      const project = runs.project({
        env: { up: 'node env/failing-up.mjs', down: 'node env/down.mjs' },
      });

      const outcome = await run(project, [], {
        SEMANTIC_CUCUMBER_LIVE_SCENARIOS: '1',
      });

      expect(outcome.exitCode).toBe(1);
      expect(outcome.stderr).toContain(ENVIRONMENT_EVENT_MARKER);
      expect(outcome.stderr).toContain(RUN_STREAM_MARKERS.failure);
    },
    SCENARIO_TIMEOUT_MS,
  );
});
