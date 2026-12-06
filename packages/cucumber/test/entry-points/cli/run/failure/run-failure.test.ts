import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { runFailureOf, type FailureSources } from '../../../../../src/entry-points/cli/run/failure/failed-step';
import { meaningfulTail } from '../../../../../src/entry-points/cli/run/failure/log-tail';
import { failureLines, reasonOf, runFailureEvent } from '../../../../../src/entry-points/cli/run/failure/run-failure';
import { RUN_STREAM_MARKERS } from '../../../../../src/support/run-stream';
import { holderOf } from '../../../../../src/entry-points/cli/environment/system-probes';

const en = createTranslator(CATALOGS.en, 'en');

const ANGULAR_START_LOG = `
> @demo-shop/storefront-angular@0.0.0 demo
> ng serve --configuration demo --host 0.0.0.0 --port 4330

Node.js version v22.14.0 detected.
The Angular CLI requires a minimum Node.js version of v22.22.3 or v24.15.0 or v26.0.0.

Please update your Node.js version or visit https://nodejs.org/ for additional instructions.

`;

const sources = (log: string, more: Partial<FailureSources> = {}): FailureSources => ({
  nodeFrom: 'server',
  tail: (file) => (file === undefined ? [] : meaningfulTail(log)),
  nodeOnPath: () => 'v22.14.0',
  portHolder: () => undefined,
  shownPath: (file) => file.replace('/project/', ''),
  fileName: (file) => file.split('/').pop() ?? file,
  ...more,
});

describe('the end of a log on a failure', () => {
  it('drops blank lines and npm’s banner, which take the place of the lines that explain', () => {
    expect(meaningfulTail(ANGULAR_START_LOG)).toEqual([
      'Node.js version v22.14.0 detected.',
      'The Angular CLI requires a minimum Node.js version of v22.22.3 or v24.15.0 or v26.0.0.',
      'Please update your Node.js version or visit https://nodejs.org/ for additional instructions.',
    ]);
  });

  it('keeps the last lines only, without their colours', () => {
    const log = Array.from({ length: 40 }, (_, index) => `\u001b[91mline ${index}\u001b[0m`).join('\n');

    expect(meaningfulTail(log)).toEqual(Array.from({ length: 15 }, (_, index) => `line ${index + 25}`));
  });

  it('keeps a line that only looks like a prompt', () => {
    expect(meaningfulTail('> not a banner\nerror')).toEqual(['> not a banner', 'error']);
  });
});

describe('a run that stopped before its scenarios', () => {
  const failed = {
    step: 'start' as const,
    reason: '"npm run demo" stopped before the environment responded.',
    command: 'npm run demo',
    logFile: '/project/reports/env-start.log',
  };

  it('carries the end of the failed step’s log, the facts and the likely cause', () => {
    const failure = runFailureOf(failed, sources(ANGULAR_START_LOG), en);

    expect(failure.tail).toHaveLength(3);
    expect(failure.facts).toEqual({ node: 'v22.14.0', nodeFrom: 'server', command: 'npm run demo', log: 'reports/env-start.log' });
    expect(failure.logName).toBe('env-start.log');
    expect(failure.diagnosis?.cause).toBe('The run uses Node v22.14.0; the project asks for v22.22.3 or v24.15.0 or v26.0.0.');
  });

  it('ends the console on the likely cause, after the log’s end and the facts', () => {
    const lines = failureLines(runFailureOf(failed, sources(ANGULAR_START_LOG), en), en);

    expect(lines[0]).toBe(failed.reason);
    expect(lines).toContain('Last lines of reports/env-start.log:');
    expect(lines).toContain('  │ Node.js version v22.14.0 detected.');
    expect(lines).toContain('Command: npm run demo');
    expect(lines.find((line) => line.startsWith('Node: '))).toContain("v22.14.0, the server's");
    expect(lines.slice(-3)).toEqual([
      'Likely cause: The run uses Node v22.14.0; the project asks for v22.22.3 or v24.15.0 or v26.0.0.',
      'What to do: restart the server from a terminal at the right version, then open the project again from it.',
      '  $ nvm use && npx semantic-cucumber server stop',
    ]);
  });

  it('says the facts alone when the case is unknown', () => {
    const lines = failureLines(runFailureOf(failed, sources('something odd'), en), en);

    expect(lines.some((line) => line.startsWith('Likely cause'))).toBe(false);
    expect(lines.at(-1)).toBe('Log: reports/env-start.log');
  });

  it('says when no node is on the PATH', () => {
    const failure = runFailureOf({ step: 'cucumber', reason: 'boom', command: 'semantic-cucumber run' }, sources('', { nodeOnPath: () => undefined, nodeFrom: 'terminal' }), en);

    expect(failureLines(failure, en)).toContain("Node: none on the PATH (this terminal's)");
    expect(failure.facts.log).toBeUndefined();
  });

  it('is sent to the page on one marked line', () => {
    const failure = runFailureOf(failed, sources(ANGULAR_START_LOG), en);
    const line = runFailureEvent(failure);

    expect(line.startsWith(RUN_STREAM_MARKERS.failure)).toBe(true);
    expect(line).not.toContain('\n');
    expect(JSON.parse(line.slice(RUN_STREAM_MARKERS.failure.length))).toEqual(failure);
  });
});

describe('who holds a port', () => {
  it('reads the first process of lsof’s field output', () => {
    expect(holderOf('p4242\ncnode\nf23\n')).toEqual({ pid: 4242, command: 'node' });
    expect(holderOf('')).toBeUndefined();
  });
});

describe('why a run stopped', () => {
  it('says the cause Cucumber 10 hides behind the hook that failed', () => {
    const hook = new Error('a BeforeAll hook errored, process exiting: index.cjs:9205', {
      cause: new Error("browserType.launch: Executable doesn't exist at /cache/chromium-1105"),
    });

    expect(reasonOf(hook)).toBe("a BeforeAll hook errored, process exiting: index.cjs:9205\nbrowserType.launch: Executable doesn't exist at /cache/chromium-1105");
  });

  it('follows a cause down to its own', () => {
    expect(reasonOf(new Error('a', { cause: new Error('b', { cause: 'c' }) }))).toBe('a\nb\nc');
  });

  it('is the message alone when there is no cause, and the value itself when no error was thrown', () => {
    expect(reasonOf(new Error('boom'))).toBe('boom');
    expect(reasonOf('boom')).toBe('boom');
  });
});
