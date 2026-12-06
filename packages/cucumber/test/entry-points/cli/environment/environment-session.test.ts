import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  EnvironmentSessionFile,
  environmentSessionFile,
  reuseVerdict,
  type EnvironmentSession,
  type WantedEnvironment,
} from '../../../../src/entry-points/cli/environment/environment-session';

const kept: EnvironmentSession = {
  project: '/work/orders',
  stack: 'mysql',
  composeProject: 'orders',
  configuration: 'config-1',
  code: 'code-1',
  startedAt: 1_000,
  lastRunAt: 2_000,
  down: 'docker compose down --volumes',
  variables: { COMPOSE_PROFILES: 'mysql' },
};

const wanted: WantedEnvironment = { project: '/work/orders', stack: 'mysql', configuration: 'config-1', code: 'code-1', fresh: false };

describe('whether a run reuses the environment the library kept', () => {
  it('reuses it when it is the same project, stack, configuration and code, and it answers', () => {
    expect(reuseVerdict(kept, wanted, true)).toEqual({ kind: 'reuse' });
  });

  it('restarts for another project, which holds the same ports', () => {
    expect(reuseVerdict(kept, { ...wanted, project: '/work/inventory' }, true)).toEqual({ kind: 'restart', cause: 'otherProject' });
  });

  it('restarts when asked to start fresh', () => {
    expect(reuseVerdict(kept, { ...wanted, fresh: true }, true)).toEqual({ kind: 'restart', cause: 'fresh' });
  });

  it('restarts for another stack', () => {
    expect(reuseVerdict(kept, { ...wanted, stack: 'postgres' }, true)).toEqual({ kind: 'restart', cause: 'otherStack' });
  });

  it('restarts when the configuration changed', () => {
    expect(reuseVerdict(kept, { ...wanted, configuration: 'config-2' }, true)).toEqual({ kind: 'restart', cause: 'configuration' });
  });

  it('restarts when the application code changed', () => {
    expect(reuseVerdict(kept, { ...wanted, code: 'code-2' }, true)).toEqual({ kind: 'restart', cause: 'code' });
  });

  it('restarts when the code cannot be read, outside git: nothing says the application is the same', () => {
    const { code: _code, ...withoutCode } = wanted;
    expect(reuseVerdict({ ...kept, code: undefined }, withoutCode, true)).toEqual({ kind: 'restart', cause: 'untracked' });
  });

  it('restarts when it no longer answers', () => {
    expect(reuseVerdict(kept, wanted, false)).toEqual({ kind: 'restart', cause: 'unhealthy' });
  });
});

describe('the kept environment, on the user’s machine', () => {
  let folder: string;
  beforeEach(() => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-session-'));
  });
  afterEach(() => fs.rmSync(folder, { recursive: true, force: true }));

  it('lives beside the registry of projects, never in a variable a later run could not read', () => {
    expect(environmentSessionFile({ platform: 'darwin', env: {}, home: '/Users/ada' })).toBe(
      '/Users/ada/Library/Application Support/semantic-cucumber/environment.json',
    );
  });

  it('is written, read back and cleared', () => {
    const file = new EnvironmentSessionFile(path.join(folder, 'environment.json'));
    expect(file.read()).toBeUndefined();

    file.write(kept);
    expect(file.read()).toEqual(kept);

    file.clear();
    expect(file.read()).toBeUndefined();
  });

  it('is readable by its owner only: it holds the variables the teardown needs', () => {
    const file = new EnvironmentSessionFile(path.join(folder, 'environment.json'));
    file.write(kept);
    expect(fs.statSync(file.file).mode & 0o777).toBe(0o600);
  });

  it('reads an unreadable file as no session', () => {
    fs.writeFileSync(path.join(folder, 'environment.json'), '{ not json');
    expect(new EnvironmentSessionFile(path.join(folder, 'environment.json')).read()).toBeUndefined();
  });
});
