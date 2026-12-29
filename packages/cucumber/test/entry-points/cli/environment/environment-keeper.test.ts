import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { EnvironmentSessionFile, type EnvironmentSession } from '../../../../src/entry-points/cli/environment/environment-session';
import { stopKeptEnvironment, watchIdleEnvironment } from '../../../../src/entry-points/cli/environment/environment-keeper';

const WATCHER = 4242;
const MINUTE = 60_000;

const session = (over: Partial<EnvironmentSession> = {}): EnvironmentSession => ({
  project: '/work/orders',
  stack: 'mysql',
  composeProject: 'orders',
  configuration: 'c',
  code: 'k',
  startedAt: 0,
  lastRunAt: 0,
  watcherPid: WATCHER,
  variables: {},
  ...over,
});

describe('a kept environment whose folder is gone', () => {
  it('is let go without its down, which could run nowhere', async () => {
    const gone = session({ project: path.join(os.tmpdir(), 'a-worktree-removed-since'), down: 'exit 1' });

    await expect(stopKeptEnvironment(gone)).resolves.toBe('folderGone');
  });
});

describe('the watcher that stops a kept environment after a while without a run', () => {
  let folder: string;
  let file: EnvironmentSessionFile;
  let clock: number;
  let stopped: EnvironmentSession[];

  beforeEach(() => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-watch-'));
    file = new EnvironmentSessionFile(path.join(folder, 'environment.json'));
    clock = 0;
    stopped = [];
  });
  afterEach(() => fs.rmSync(folder, { recursive: true, force: true }));

  const watch = (alive: (pid: number) => boolean = () => false, onSleep: () => void = () => undefined) =>
    watchIdleEnvironment({
      sessions: file,
      project: '/work/orders',
      pid: WATCHER,
      idleMs: 10 * MINUTE,
      now: () => clock,
      sleep: async (ms) => {
        clock += ms;
        onSleep();
      },
      alive,
      stop: async (kept) => {
        stopped.push(kept);
      },
    });

  it('stops the environment ten minutes after the last run, and clears the session', async () => {
    file.write(session());

    expect(await watch()).toBe('stopped');

    expect(stopped).toHaveLength(1);
    expect(clock).toBe(10 * MINUTE);
    expect(file.read()).toBeUndefined();
  });

  it('counts the ten minutes from the last run, not from the start', async () => {
    file.write(session());
    let ranAgain = false;

    await watch(
      () => false,
      () => {
        if (!ranAgain && clock >= 5 * MINUTE) {
          ranAgain = true;
          file.write(session({ lastRunAt: clock }));
        }
      },
    );

    expect(clock).toBeGreaterThanOrEqual(15 * MINUTE);
  });

  it('never stops an environment a run is using', async () => {
    file.write(session({ runningPid: 7 }));
    let running = true;

    await watch(
      (pid) => pid === 7 && running,
      () => {
        if (clock >= 30 * MINUTE) running = false;
      },
    );

    expect(clock).toBeGreaterThanOrEqual(30 * MINUTE);
    expect(stopped).toHaveLength(1);
  });

  it('leaves when the session is gone, or belongs to another watcher: someone else stopped or took over', async () => {
    expect(await watch()).toBe('gone');

    file.write(session({ watcherPid: 1 }));
    expect(await watch()).toBe('gone');
    expect(stopped).toEqual([]);
  });
});
