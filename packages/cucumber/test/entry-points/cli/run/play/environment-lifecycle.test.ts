import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { RunEnv } from '../../../../../src/configuration/project/run-config';
import type { EnvironmentPlan } from '../../../../../src/entry-points/cli/environment/environment-reuse';
import { EnvironmentSessionFile } from '../../../../../src/entry-points/cli/environment/environment-session';
import type { BackgroundCommand } from '../../../../../src/entry-points/cli/environment/run-environment';
import { EnvironmentLifecycle } from '../../../../../src/entry-points/cli/run/play/environment-lifecycle';
import type { EnvironmentCommands } from '../../../../../src/entry-points/cli/run/play/environment-ports';
import { LiveEvents } from '../../../../../src/entry-points/cli/run/play/live-events';
import { fakeHost } from './fake-host';
import { readCheckedCommandLine } from '../../../../../src/entry-points/cli/command-line/command-line';
import { RUN_SPECIFICATION, RunOptions } from '../../../../../src/entry-points/cli/run/run-options';

const START = { kind: 'start', keep: false } as const satisfies EnvironmentPlan;
const START_AND_KEEP = { kind: 'start', keep: true } as const satisfies EnvironmentPlan;

describe('the environment of a run, from up to down', () => {
  let reports: string;
  let journal: string[];
  let printed: string[];
  let backgroundAlive: boolean;
  let failing: Set<string>;
  let answering: Set<string>;

  beforeEach(() => {
    reports = fs.mkdtempSync(path.join(os.tmpdir(), 'environment-lifecycle-'));
    journal = [];
    printed = [];
    backgroundAlive = true;
    failing = new Set();
    answering = new Set();
  });
  afterEach(() => fs.rmSync(reports, { recursive: true, force: true }));

  const commands: EnvironmentCommands = {
    run: async (command) => {
      journal.push(`run ${command}`);
      if (failing.has(command)) throw new Error(`${command} failed`);
    },
    startInBackground: (command, logFile): BackgroundCommand => {
      journal.push(`start ${command}`);
      return {
        command,
        logFile,
        pid: 7,
        running: () => backgroundAlive,
        stop: async () => {
          journal.push(`stop ${command}`);
        },
      };
    },
    awaitHealth: async (url) => {
      journal.push(`await ${url}`);
      if (failing.has(url)) throw new Error(`${url} never answered`);
    },
    answers: async (url) => answering.has(url),
  };

  const lifecycleOf = (env: RunEnv, plan: EnvironmentPlan = START, sequenceTrace: string | undefined = undefined) => {
    const host = fakeHost({ cwd: reports });
    const context = {
      options: new RunOptions(readCheckedCommandLine([], RUN_SPECIFICATION)),
      console: { out: (line: string) => printed.push(line), err: (line: string) => printed.push(line) },
      translate: createTranslator(CATALOGS.en, 'en'),
      host,
    };
    const facts = {
      env,
      base: reports,
      reports,
      stack: undefined,
      mounts: { values: {}, problems: [] },
      runVariables: {},
      fresh: false,
      reuse: false,
      sequenceTrace,
    };
    return EnvironmentLifecycle.planned(facts, plan, context, LiveEvents.of(host), {
      commands,
      sessions: new EnvironmentSessionFile(path.join(reports, 'session.json')),
      keep: () => journal.push('kept'),
      armInterrupt: () => undefined,
    });
  };

  it('runs up, starts the background command, then awaits the health, in that order', async () => {
    const lifecycle = lifecycleOf({ up: 'compose up', start: 'npm start', health: 'http://app/health' });

    await lifecycle.raise();

    expect(journal).toEqual(['run compose up', 'start npm start', 'await http://app/health']);
  });

  it('deletes the trace before starting the environment', async () => {
    const trace = path.join(reports, 'sequence.ndjson');
    fs.writeFileSync(trace, '{"formatVersion":1,"started":true,"pid":7}\n');
    const lifecycle = lifecycleOf({ up: 'compose up' }, START, trace);

    await lifecycle.raise();

    expect(fs.existsSync(trace)).toBe(false);
  });

  it('keeps the trace of a service the project started itself, the run starting nothing', async () => {
    const trace = path.join(reports, 'sequence.ndjson');
    fs.writeFileSync(trace, '{"formatVersion":1,"started":true,"pid":7}\n');
    const lifecycle = lifecycleOf({}, START, trace);

    await lifecycle.raise();

    expect(fs.readFileSync(trace, 'utf8')).toBe('{"formatVersion":1,"started":true,"pid":7}\n');
  });

  it('stops the background command, then runs down, when the run is over', async () => {
    const lifecycle = lifecycleOf({ up: 'compose up', start: 'npm start', down: 'compose down' });
    await lifecycle.raise();
    journal.length = 0;

    await lifecycle.tearDown();

    expect(journal).toEqual(['stop npm start', 'run compose down']);
  });

  it('tears down once, however many times it is asked: the end of the run and an interruption both ask', async () => {
    const lifecycle = lifecycleOf({ up: 'compose up', down: 'compose down' });
    await lifecycle.raise();
    journal.length = 0;

    await Promise.all([lifecycle.tearDown(), lifecycle.tearDown()]);

    expect(journal).toEqual(['run compose down']);
  });

  it('still runs down after up failed: a half-built environment must not leak', async () => {
    failing.add('compose up');
    const lifecycle = lifecycleOf({ up: 'compose up', down: 'compose down' });

    await expect(lifecycle.raise()).rejects.toThrow('compose up failed');
    await lifecycle.tearDown();

    expect(journal).toEqual(['run compose up', 'run compose down']);
    expect(lifecycle.stoppedAt()).toMatchObject({ step: 'up', command: 'compose up' });
  });

  it('blames the start command when it died while its health was awaited', async () => {
    failing.add('http://app/health');
    const lifecycle = lifecycleOf({ start: 'npm start', health: 'http://app/health' });
    backgroundAlive = false;

    await expect(lifecycle.raise()).rejects.toThrow();

    expect(lifecycle.stoppedAt()).toMatchObject({ step: 'start', command: 'npm start' });
  });

  it('keeps the environment for the next runs when the plan asks, and leaves it up at the end', async () => {
    const lifecycle = lifecycleOf({ up: 'compose up', down: 'compose down' }, START_AND_KEEP);

    await lifecycle.raise();
    await lifecycle.tearDown();

    expect(journal).toEqual(['run compose up', 'kept']);
    expect(lifecycle.isKept).toBe(true);
  });

  it('raises nothing and tears nothing down when it reuses an environment an earlier run kept', async () => {
    const session = { project: reports, stack: '', configuration: 'c', startedAt: 0, lastRunAt: 0, env: {}, variables: {} };
    const lifecycle = lifecycleOf({ up: 'compose up', down: 'compose down' }, { kind: 'reuse', session } as EnvironmentPlan);

    await lifecycle.tearDown();

    expect(lifecycle.raises).toBe(false);
    expect(journal).toEqual([]);
  });

  it('says nothing of where it stopped while it has begun nothing', () => {
    const lifecycle = lifecycleOf({ up: 'compose up', down: 'compose down' });

    expect(lifecycle.stoppedAt()).toBeUndefined();
  });

  it('refuses to start anything when something already answers the health of a start command without up', async () => {
    answering.add('http://app/health');
    const lifecycle = lifecycleOf({ start: 'npm start', health: 'http://app/health' });

    await expect(lifecycle.refuseAnAnswerAlreadyThere()).rejects.toThrow('Something already answers at http://app/health');

    expect(journal).toEqual([]);
    expect(lifecycle.stoppedAt()).toMatchObject({ step: 'start' });
  });

  it('says the teardown did not complete when down fails', async () => {
    failing.add('compose down');
    const lifecycle = lifecycleOf({ up: 'compose up', down: 'compose down' });
    await lifecycle.raise();

    await lifecycle.tearDown();

    expect(printed.some((line) => line.startsWith('Incomplete teardown: compose down failed'))).toBe(true);
  });
});
