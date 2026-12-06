import { EventEmitter } from 'node:events';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { backgroundLaunch, signalProcessTree, somethingAnswers, STOP_MESSAGE, teardownOnInterrupt } from '../../../../src/entry-points/cli/environment/run-environment';

const recording = (kill: (pid: number, signal: NodeJS.Signals) => void = () => undefined, status: number | null = 0) => {
  const calls: unknown[] = [];
  return {
    calls,
    system: {
      kill: (pid: number, signal: NodeJS.Signals) => {
        calls.push(['kill', pid, signal]);
        kill(pid, signal);
      },
      taskkill: (args: readonly string[]) => {
        calls.push(['taskkill', ...args]);
        return status;
      },
    },
  };
};

describe('backgroundLaunch', () => {
  it('starts the command in a process group of its own on POSIX', () => {
    expect(backgroundLaunch('npm start', 'darwin')).toEqual({ file: 'npm start', args: [], options: { shell: true, detached: true } });
  });

  it('starts the command under a detached node holder on Windows, the shell itself not detached and hidden', () => {
    const launch = backgroundLaunch('npm start', 'win32');

    expect(launch.file).toBe(process.execPath);
    expect(launch.args[0]).toBe('-e');
    expect(launch.args[2]).toBe('npm start');
    expect(launch.options).toEqual({ detached: true, windowsHide: true });
    expect(launch.args[1]).toContain("spawn(process.argv[1], { shell: true, stdio: 'inherit', windowsHide: true })");
  });
});

describe('signalProcessTree', () => {
  it('signals the whole process group on POSIX', () => {
    const { calls, system } = recording();

    expect(signalProcessTree(4242, 'SIGTERM', 'linux', system)).toBe(true);
    expect(calls).toEqual([['kill', -4242, 'SIGTERM']]);
  });

  it('says nothing was signalled when the group is already gone', () => {
    const { system } = recording(() => {
      throw new Error('ESRCH');
    });

    expect(signalProcessTree(4242, 'SIGKILL', 'darwin', system)).toBe(false);
  });

  it('kills the tree with taskkill on Windows, forced even for a polite stop', () => {
    const { calls, system } = recording();

    expect(signalProcessTree(4242, 'SIGTERM', 'win32', system)).toBe(true);
    expect(calls).toEqual([['taskkill', '/pid', '4242', '/T', '/F']]);
  });

  it('says nothing was signalled when taskkill found no such process', () => {
    const { system } = recording(undefined, 128);

    expect(signalProcessTree(4242, 'SIGTERM', 'win32', system)).toBe(false);
  });
});

/** A run's process started by the server: its signals and messages sent by hand, its channel watched. */
function runProcess() {
  const host = Object.assign(new EventEmitter(), { unrefs: 0, channel: { unref: () => (host.unrefs += 1) } });
  return host;
}

describe('a run the page stops', () => {
  it('tears down then exits with code 130 when the server asks it to stop', async () => {
    const host = runProcess();
    const steps: string[] = [];
    const exited = new Promise<number>((resolve) => teardownOnInterrupt(async () => void steps.push('teardown'), resolve, host));

    host.emit('message', STOP_MESSAGE);

    expect(await exited).toBe(130);
    expect(steps).toEqual(['teardown']);
  });

  it('ignores any other message', () => {
    const host = runProcess();
    const steps: string[] = [];
    teardownOnInterrupt(async () => void steps.push('teardown'), () => undefined, host);

    host.emit('message', { type: 'other' });

    expect(steps).toEqual([]);
  });

  // A listened channel keeps a process alive: the run would never end once its scenarios did.
  it('lets the run end while it listens to the server', () => {
    const host = runProcess();
    teardownOnInterrupt(async () => undefined, () => undefined, host);

    expect(host.unrefs).toBe(1);
  });

  it('listens to nothing once the run has torn down by itself', () => {
    const host = runProcess();
    const stopWatching = teardownOnInterrupt(async () => undefined, () => undefined, host);

    stopWatching();

    expect(['SIGINT', 'SIGTERM', 'message'].map((event) => host.listenerCount(event))).toEqual([0, 0, 0]);
  });

  it('listens to no message when no server started it', () => {
    const host = Object.assign(new EventEmitter(), { channel: undefined });
    teardownOnInterrupt(async () => undefined, () => undefined, host);

    expect(host.listenerCount('message')).toBe(0);
  });
});

describe('an address answered before env.start', () => {
  let server: http.Server | undefined;
  afterEach(() => new Promise<void>((resolve) => (server === undefined ? resolve() : server.close(() => resolve()))));

  async function serving(status: number): Promise<string> {
    server = http.createServer((_request, response) => response.writeHead(status).end());
    await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}/health`;
  }

  it('is taken when anything answers there, an error status included', async () => {
    expect(await somethingAnswers(await serving(200))).toBe(true);
    await new Promise<void>((resolve) => server?.close(() => resolve()));
    expect(await somethingAnswers(await serving(503))).toBe(true);
  });

  it('is free when nothing listens there', async () => {
    const url = await serving(200);
    await new Promise<void>((resolve) => server?.close(() => resolve()));
    server = undefined;

    expect(await somethingAnswers(url)).toBe(false);
  });
});
