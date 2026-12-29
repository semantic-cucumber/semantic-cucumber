import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { runProcess, type ProcessOutcome } from './processes';
import { cucumberSuite } from './project-templates';
import { ScratchProject, type ProjectFiles } from './scratch-project';
import { ENTRY_POINT, isolatedEnvironment } from './semantic-cucumber';

export const RUN_TIMEOUT_MS = 90_000;
export const SCENARIO_TIMEOUT_MS = 4 * RUN_TIMEOUT_MS;
export const ENVIRONMENT_EVENT_MARKER = '@@ENV@@';

const JOURNAL = `import fs from 'node:fs';
export function record(event) {
  fs.appendFileSync('journal.log', event + '\\n');
}
`;

const UP = `import { record } from './journal.mjs';
record(['up', 'stack=' + (process.env.SEMANTIC_CUCUMBER_STACK ?? '-'), 'compose=' + (process.env.COMPOSE_PROJECT_NAME ?? '-'), 'db=' + (process.env.DB ?? '-'), 'greeting=' + (process.env.GREETING ?? '-')].join(' '));
`;

const DOWN = `import { record } from './journal.mjs';
record('down');
`;

const FAILING_UP = `import { record } from './journal.mjs';
record('up-failed');
process.exit(1);
`;

const SERVER = `import http from 'node:http';
import { record } from './journal.mjs';
const server = http.createServer((request, response) => response.end('ok'));
server.listen(Number(process.argv[2]), '127.0.0.1', () => record('start'));
process.on('SIGTERM', () => {
  record('stopped');
  process.exit(0);
});
`;

const SLOW_DOWN = `import { record } from './journal.mjs';
record('down');
setTimeout(() => {}, 3_000);
`;

const HANGING_UP = `import { record } from './journal.mjs';
record('up-waits');
setTimeout(() => {}, 60_000);
`;

const DYING_START = `import { record } from './journal.mjs';
record('start-died');
process.exit(1);
`;

const SCENARIOS_MARK = `import fs from 'node:fs';
import { BeforeAll } from '@cucumber/cucumber';

BeforeAll(() => {
  fs.appendFileSync('journal.log', 'scenarios\\n');
});
`;

export const FAILING_FEATURE = `Feature: Refuse an order

  Scenario: A customer orders an item out of stock
    When the customer orders "SKU-404"
    Then the order for "SKU-404" is accepted
`;

export const TAGGED_FEATURE = `Feature: Smoke

  @smoke
  Scenario: A customer places a second order for an item in stock
    Given the item "SKU-2" is in stock
    When the customer orders "SKU-2"
    Then the order for "SKU-2" is accepted
`;

/** A scenario still playing when the test interrupts its run. */
export const WAITING_SCENARIO = waitingScenario(50_000);

/** A scenario that ends well while the environment of its interrupted run comes down. */
export const SOON_OVER_SCENARIO = waitingScenario(1_000);

function waitingScenario(milliseconds: number): ProjectFiles {
  return {
  'features/waiting/waiting.feature': `Feature: Wait

  Scenario: The run is interrupted
    Given the scenario waits
`,
  'steps/waiting.steps.ts': `import { Given } from '@cucumber/cucumber';

Given('the scenario waits', { timeout: 60_000 }, () => new Promise((resolve) => setTimeout(resolve, ${milliseconds})));
`,
  };
}

const ENVIRONMENT_SCRIPTS: ProjectFiles = {
  'env/journal.mjs': JOURNAL,
  'env/up.mjs': UP,
  'env/down.mjs': DOWN,
  'env/slow-down.mjs': SLOW_DOWN,
  'env/hanging-up.mjs': HANGING_UP,
  'env/failing-up.mjs': FAILING_UP,
  'env/server.mjs': SERVER,
  'env/dying-start.mjs': DYING_START,
  'steps/support/scenarios-mark.ts': SCENARIOS_MARK,
};

export const RAISED_AND_TORN_DOWN = {
  up: 'node env/up.mjs',
  down: 'node env/down.mjs',
};

export class ScratchRuns {
  private readonly projects: ScratchProject[] = [];
  private readonly servers: http.Server[] = [];

  project(configuration: Readonly<Record<string, unknown>>, files: ProjectFiles = {}): ScratchProject {
    const project = ScratchProject.create('run-lifecycle', {
      ...cucumberSuite(),
      ...ENVIRONMENT_SCRIPTS,
      'semantic-cucumber.json': `${JSON.stringify(configuration, null, 2)}\n`,
      ...files,
    });
    this.projects.push(project);
    return project;
  }

  async answeringServer(port: number): Promise<void> {
    const server = http.createServer((request, response) => response.end('ok'));
    await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
    this.servers.push(server);
  }

  async removeAll(): Promise<void> {
    for (const server of this.servers.splice(0)) await new Promise((resolve) => server.close(resolve));
    for (const project of this.projects.splice(0)) project.remove();
  }
}

export async function freePort(): Promise<number> {
  const server = net.createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as net.AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

export async function semanticCucumber(project: ScratchProject, args: readonly string[], exported: NodeJS.ProcessEnv = {}): Promise<ProcessOutcome> {
  return runProcess(process.execPath, [ENTRY_POINT, ...args], {
    cwd: project.root,
    env: { ...isolatedEnvironment(project), ...exported },
    timeoutMs: RUN_TIMEOUT_MS,
  });
}

export async function run(project: ScratchProject, args: readonly string[] = [], exported: NodeJS.ProcessEnv = {}): Promise<ProcessOutcome> {
  // A port nobody serves: --no-serve still hands the page to a server it finds, and the user's own one may be up.
  const port = await freePort();
  return semanticCucumber(project, ['run', '--no-serve', '--reports', 'reports', '--port', String(port), ...args], exported);
}

/** Plays the suite, and signals the command alone, as a CI job cancelled does, once the journal says it got that far: its scenarios playing, by default. */
export async function interruptedRun(project: ScratchProject, signal: NodeJS.Signals, args: readonly string[] = [], once = 'scenarios'): Promise<ProcessOutcome> {
  const port = await freePort();
  return runProcess(process.execPath, [ENTRY_POINT, 'run', '--no-serve', '--reports', 'reports', '--port', String(port), ...args], {
    cwd: project.root,
    env: isolatedEnvironment(project),
    timeoutMs: RUN_TIMEOUT_MS,
    started: (child) => {
      const watch = setInterval(() => {
        if (!eventsOf(project).includes(once)) return;
        clearInterval(watch);
        child.kill(signal);
      }, 50);
      child.on('exit', () => clearInterval(watch));
    },
  });
}

// One file for both streams: the order between what goes to stdout and to stderr is the order they were written in.
export async function runInterleaved(project: ScratchProject): Promise<string> {
  const port = await freePort();
  const printedFile = path.join(path.dirname(project.root), 'printed.log');
  const printed = fs.openSync(printedFile, 'w');
  await new Promise<void>((resolve, reject) => {
    const child = spawn(process.execPath, [ENTRY_POINT, 'run', '--no-serve', '--reports', 'reports', '--port', String(port)], {
      cwd: project.root,
      env: isolatedEnvironment(project),
      stdio: ['ignore', printed, printed],
    });
    child.on('error', reject);
    child.on('close', () => resolve());
  });
  fs.closeSync(printed);
  return fs.readFileSync(printedFile, 'utf8');
}

export function journalOf(project: ScratchProject): string[] {
  return project.has('journal.log') ? project.read('journal.log').trim().split('\n') : [];
}

export function eventsOf(project: ScratchProject): string[] {
  return journalOf(project).map((line) => line.split(' ')[0] ?? '');
}

export function upOf(project: ScratchProject): Readonly<Record<string, string>> {
  const line = journalOf(project).find((entry) => entry.startsWith('up '));
  if (line === undefined) throw new Error(`No up in the journal: ${journalOf(project).join(' | ')}`);
  return Object.fromEntries(
    line
      .split(' ')
      .slice(1)
      .map((pair) => pair.split('=') as [string, string]),
  );
}
