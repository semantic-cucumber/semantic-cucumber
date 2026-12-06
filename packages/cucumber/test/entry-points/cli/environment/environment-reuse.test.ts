import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { planEnvironment, releaseAfterRun, type EnvironmentChoice } from '../../../../src/entry-points/cli/environment/environment-reuse';
import { EnvironmentSessionFile, type EnvironmentSession } from '../../../../src/entry-points/cli/environment/environment-session';

const RUN = 77;

const kept: EnvironmentSession = {
  project: '/work/orders',
  stack: 'mysql',
  composeProject: 'orders',
  configuration: 'c',
  code: 'k',
  startedAt: 0,
  lastRunAt: 100,
  variables: {},
};

describe('what a run does with the kept environment', () => {
  let folder: string;
  let sessions: EnvironmentSessionFile;
  let stopped: EnvironmentSession[];

  beforeEach(() => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-plan-'));
    sessions = new EnvironmentSessionFile(path.join(folder, 'environment.json'));
    stopped = [];
  });
  afterEach(() => fs.rmSync(folder, { recursive: true, force: true }));

  const choice = (over: Partial<EnvironmentChoice> = {}): EnvironmentChoice => ({
    sessions,
    wanted: { project: '/work/orders', stack: 'mysql', configuration: 'c', code: 'k', fresh: false },
    reuse: true,
    ci: false,
    pid: RUN,
    now: () => 500,
    healthy: async () => true,
    stop: async (session) => {
      stopped.push(session);
    },
    ...over,
  });

  it('reuses the right one, and claims it for this run so that the watcher leaves it alone', async () => {
    sessions.write(kept);

    const plan = await planEnvironment(choice());

    expect(plan.kind).toBe('reuse');
    expect(sessions.read()).toMatchObject({ runningPid: RUN, lastRunAt: 500 });
    expect(stopped).toEqual([]);
  });

  it('starts one and keeps it when none is kept', async () => {
    expect(await planEnvironment(choice())).toEqual({ kind: 'start', keep: true });
  });

  it('stops the kept one and starts its own when the code changed, saying why', async () => {
    sessions.write(kept);

    const plan = await planEnvironment(choice({ wanted: { ...choice().wanted, code: 'other' } }));

    expect(plan).toEqual({ kind: 'start', keep: true, stopped: { project: '/work/orders', cause: 'code' } });
    expect(stopped).toHaveLength(1);
    expect(sessions.read()).toBeUndefined();
  });

  it('asks the health only of the environment that is otherwise the right one', async () => {
    sessions.write(kept);
    let asked = 0;

    await planEnvironment(choice({ wanted: { ...choice().wanted, stack: 'postgres' }, healthy: async () => ++asked > 0 }));

    expect(asked).toBe(0);
  });

  it('restarts an environment that no longer answers', async () => {
    sessions.write(kept);

    const plan = await planEnvironment(choice({ healthy: async () => false }));

    expect(plan).toMatchObject({ kind: 'start', stopped: { cause: 'unhealthy' } });
  });

  it('stops the one another project kept even without --reuse-env: one environment at a time holds the ports', async () => {
    sessions.write({ ...kept, project: '/work/shipping' });

    const plan = await planEnvironment(choice({ reuse: false }));

    expect(plan).toEqual({ kind: 'start', keep: false, stopped: { project: '/work/shipping', cause: 'oneAtATime' } });
    expect(stopped.map((session) => session.project)).toEqual(['/work/shipping']);
  });

  it('neither keeps nor reuses under CI, and says the flag was ignored', async () => {
    sessions.write(kept);

    const plan = await planEnvironment(choice({ ci: true }));

    expect(plan).toEqual({ kind: 'start', keep: false, stopped: { project: '/work/orders', cause: 'oneAtATime' }, ignoredInCi: true });
  });

  it('hands the environment back after the run: the idle delay starts again from its end', async () => {
    sessions.write({ ...kept, runningPid: RUN });

    releaseAfterRun(sessions, RUN, 900);

    const session = sessions.read();
    expect(session?.lastRunAt).toBe(900);
    expect(session?.runningPid).toBeUndefined();
  });

  it('leaves alone a session another run claimed since', () => {
    sessions.write({ ...kept, runningPid: 12 });

    releaseAfterRun(sessions, RUN, 900);

    expect(sessions.read()).toMatchObject({ runningPid: 12, lastRunAt: 100 });
  });
});
