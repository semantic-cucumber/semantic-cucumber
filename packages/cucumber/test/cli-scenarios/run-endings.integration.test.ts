import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { registryFile } from '../../src/configuration/user/registry-location';
import { runProcess, type ProcessOutcome } from './processes';
import { FAILING_FEATURE, RAISED_AND_TORN_DOWN, SCENARIO_TIMEOUT_MS, SOON_OVER_SCENARIO, ScratchRuns, WAITING_SCENARIO, eventsOf, freePort, interruptedRun, run } from './run-environment-project';
import type { ProjectFiles, ScratchProject } from './scratch-project';
import { ENTRY_POINT, isolatedEnvironment, semanticCucumber } from './semantic-cucumber';

const runs = new ScratchRuns();
const onPosix = it.skipIf(process.platform === 'win32');

afterEach(() => runs.removeAll());

const DOWN_IN_TWO_STEPS: ProjectFiles = {
  'env/long-down.mjs': "import { record } from './journal.mjs';\nrecord('down');\nsetTimeout(() => record('down-over'), 1_500);\n",
};
const LONG_TEARDOWN = { ...RAISED_AND_TORN_DOWN, down: 'node env/long-down.mjs' };

/** Signals the command as npm and a terminal do together: the same signal, relayed, at the same instant. */
async function signalledTwice(project: ScratchProject, signal: NodeJS.Signals): Promise<ProcessOutcome> {
  const port = await freePort();
  return runProcess(process.execPath, [ENTRY_POINT, 'run', '--no-serve', '--reports', 'reports', '--port', String(port)], {
    cwd: project.root,
    env: isolatedEnvironment(project),
    timeoutMs: SCENARIO_TIMEOUT_MS,
    started: (child) => {
      const watch = setInterval(() => {
        if (!eventsOf(project).includes('scenarios')) return;
        clearInterval(watch);
        child.kill(signal);
        setTimeout(() => child.kill(signal), 50);
      }, 50);
      child.on('exit', () => clearInterval(watch));
    },
  });
}

describe('an interrupted run', () => {
  onPosix.each(['SIGINT', 'SIGHUP'] as const)(
    'tears its whole environment down when %s comes twice, as under npm run',
    async (signal) => {
      const project = runs.project({ env: LONG_TEARDOWN }, { ...WAITING_SCENARIO, ...DOWN_IN_TWO_STEPS });

      const outcome = await signalledTwice(project, signal);

      expect(outcome.exitCode).toBe(130);
      expect(eventsOf(project)).toEqual(['up', 'scenarios', 'down', 'down-over']);
    },
    SCENARIO_TIMEOUT_MS,
  );

  onPosix(
    'writes no report of scenarios played against an environment that was coming down',
    async () => {
      const project = runs.project({ env: { ...RAISED_AND_TORN_DOWN, down: 'node env/slow-down.mjs' } }, SOON_OVER_SCENARIO);

      await interruptedRun(project, 'SIGTERM');

      expect(project.has('reports/semantic-exec.json')).toBe(false);
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe('a run its suite ends', () => {
  it.each([
    ['calls process.exit', "import { AfterAll } from '@cucumber/cucumber';\n\nAfterAll(() => process.exit(0));\n"],
    ['awaits what never comes', 'await new Promise(() => {});\nexport {};\n'],
  ])(
    'is never a success when its code %s',
    async (_, steps) => {
      const project = runs.project({}, { 'steps/ending.steps.ts': steps });

      const outcome = await run(project);

      expect(outcome.exitCode).toBe(1);
      expect(outcome.stderr).toContain('The process ended before the run had its result.');
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    'keeps the code of its failure when its code exits with 0 as the environment comes down',
    async () => {
      const lateExit = "import { AfterAll } from '@cucumber/cucumber';\n\nAfterAll(() => void setTimeout(() => process.exit(0), 700));\n";
      const project = runs.project({ env: { ...RAISED_AND_TORN_DOWN, down: 'node env/slow-down.mjs' } }, { 'features/ordering/refuse-order.feature': FAILING_FEATURE, 'steps/ending.steps.ts': lateExit });

      expect((await run(project)).exitCode).toBe(1);
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    'keeps its result when the suite fails outside every step as the environment comes down',
    async () => {
      const lateFailure = `import fs from 'node:fs';

const watch = setInterval(() => {
  if (!fs.readFileSync('journal.log', 'utf8').includes('down')) return;
  clearInterval(watch);
  throw new Error('the pool lost its server');
}, 50);
`;
      const project = runs.project({ env: { ...RAISED_AND_TORN_DOWN, down: 'node env/slow-down.mjs' } }, { 'steps/pool.steps.ts': lateFailure });

      const outcome = await run(project);

      expect(outcome.exitCode).toBe(0);
      expect(outcome.stderr).toContain('the pool lost its server');
      expect(outcome.stdout).toContain('semantic-report.html');
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe('a run that meets a feature Cucumber cannot read', () => {
  it(
    'raises no environment, names the file and the line, and exits with 1',
    async () => {
      const project = runs.project({ env: RAISED_AND_TORN_DOWN }, { 'features/broken.feature': 'Feature: Broken\n\n  Scenario: s\n    Given the customer orders "SKU-1"\n    oops not gherkin\n' });

      const outcome = await run(project);

      expect(outcome.exitCode).toBe(1);
      expect(outcome.stderr).toContain('features/broken.feature:5');
      expect(eventsOf(project)).toEqual([]);
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe('the end of a run, whatever happens around its result', () => {
  it(
    'tears the environment down though a file it would remove cannot be',
    async () => {
      const project = runs.project({ env: RAISED_AND_TORN_DOWN }, { 'reports/.execution-report.stream/kept.txt': '' });

      await run(project);

      expect(eventsOf(project).at(-1)).toBe('down');
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    'reads nothing of the last run when its Cucumber configuration plays nothing',
    async () => {
      const project = runs.project({}, { 'cucumber.mjs': "export default { import: ['steps/**/*.ts'], dryRun: process.env['DRY'] === '1' };\n" });
      const played = await run(project);

      const dry = await run(project, [], { DRY: '1' });

      expect(played.stdout).toContain('✔');
      expect(dry.stdout).not.toContain('✔');
      expect(dry.exitCode).toBe(0);
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    'keeps its code and gives its report when the report server cannot start',
    async () => {
      const project = runs.project({ env: RAISED_AND_TORN_DOWN });
      const machine = path.dirname(registryFile({ platform: process.platform, env: {}, home: project.home }));
      fs.mkdirSync(path.dirname(machine), { recursive: true });
      fs.writeFileSync(machine, 'a file where the folder of the server goes');
      const port = await freePort();

      const outcome = await semanticCucumber(project, 'run', '--serve', '--reports', 'reports', '--port', String(port));

      expect(outcome.exitCode).toBe(0);
      expect(outcome.stdout).toContain('semantic-report.html');
    },
    SCENARIO_TIMEOUT_MS,
  );
});
