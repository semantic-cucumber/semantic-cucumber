import { describe, expect, it } from 'vitest';
import { failurePointOf, runItselfStopped } from '../../../../../src/entry-points/cli/run/failure/failure-point';

const logs = { environment: '/reports/env.log', start: '/reports/start.log' };
const commandLine = ['run', '--no-serve'];

describe('where a run that stopped stopped', () => {
  it('names the command of up and its log when up failed', () => {
    expect(failurePointOf({ step: 'up', env: { up: 'docker compose up' }, logs, startDied: false, commandLine })).toEqual({
      step: 'up',
      command: 'docker compose up',
      logFile: '/reports/env.log',
    });
  });

  it('blames the start command, with its own log, when it died while its health was awaited', () => {
    const env = { start: 'npm start', health: 'http://localhost:4320/' };

    expect(failurePointOf({ step: 'health', env, logs, startDied: true, commandLine })).toEqual({
      step: 'start',
      command: 'npm start',
      logFile: '/reports/start.log',
    });
  });

  it('names the health address and how long it was awaited when it never answered', () => {
    const env = { up: 'docker compose up', health: 'http://localhost:8080/health', healthTimeoutSeconds: 5 };

    expect(failurePointOf({ step: 'health', env, logs, startDied: false, commandLine })).toEqual({
      step: 'health',
      command: 'docker compose up',
      logFile: '/reports/env.log',
      health: { url: 'http://localhost:8080/health', seconds: 5 },
    });
  });

  it('awaits a health address three minutes when the project sets no timeout', () => {
    const point = failurePointOf({ step: 'health', env: { up: 'u', health: 'http://h/' }, logs, startDied: false, commandLine });

    expect(point.health?.seconds).toBe(180);
  });

  it('names the command line of the run, and no log, when the run itself stopped once it had taken over', () => {
    expect(runItselfStopped(['run', '--stack', 'mysql'])).toEqual({ step: 'cucumber', command: 'semantic-cucumber run --stack mysql' });
  });
});
