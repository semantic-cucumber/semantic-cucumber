import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PACKAGE_ROOT } from '../../../package-paths';
import { once, runEnvCommand, signalProcessTree, startInBackground, teardownOnInterrupt, waitUntilHealthy } from '../../../../src/entry-points/cli/environment/run-environment';

// A shell that starts a server behind it: stopping must reach the server, not only the shell.
const serverOn = (port: number) =>
  `${JSON.stringify(process.execPath)} -e "require('http').createServer((q, r) => r.end('ok')).listen(${port})"`;
const answers = async (url: string) => fetch(url).then((response) => response.ok).catch(() => false);
// On Windows the holder already puts a shell, then the server, under what stopping reaches.
const nestedShell = (command: string) => (process.platform === 'win32' ? command : `sh -c '${command.replace(/'/g, "'\\''")}'`);
// Printed by node, not echo: cmd's echo keeps the quotes and writes in the console's code page.
const printing = (text: string, code = 0) => `${JSON.stringify(process.execPath)} -e "console.log('${text}'); process.exit(${code})"`;

describe('startInBackground', () => {
  let directory: string;
  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'run-env-'));
  });
  afterEach(() => fs.rmSync(directory, { recursive: true, force: true }));

  it('keeps a server running during the run then stops it, subprocesses included', async () => {
    const port = 43000 + Math.floor(Math.random() * 1000);
    const server = startInBackground(nestedShell(serverOn(port)), path.join(directory, 'start.log'));

    await waitUntilHealthy(`http://127.0.0.1:${port}/`, 20, server);
    expect(await answers(`http://127.0.0.1:${port}/`)).toBe(true);

    await server.stop();
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(server.running()).toBe(false);
    expect(await answers(`http://127.0.0.1:${port}/`)).toBe(false);
  }, 30_000);

  it('fails at once, its output in its log, when the command dies before the environment answers', async () => {
    const log = path.join(directory, 'start.log');
    const failing = startInBackground(printing('port déjà pris', 3), log);

    await expect(waitUntilHealthy('http://127.0.0.1:1/', 60, failing)).rejects.toThrow('stopped before the environment responded');
    expect(fs.readFileSync(log, 'utf8')).toContain('port déjà pris');
  }, 30_000);

  it('leaves the server running once the run is gone, for a kept environment, until it is stopped by its pid', async () => {
    const port = 44000 + Math.floor(Math.random() * 1000);
    const log = path.join(directory, 'start.log');
    const runner = path.join(directory, 'run.mjs');
    const runEnvironment = pathToFileURL(path.join(PACKAGE_ROOT, 'src/entry-points/cli/environment/run-environment.ts')).href;
    fs.writeFileSync(
      runner,
      `import { startInBackground } from ${JSON.stringify(runEnvironment)};\n` +
        `const server = startInBackground(${JSON.stringify(serverOn(port))}, ${JSON.stringify(log)});\n` +
        `console.log(server.pid);\n` +
        `process.exit(0);\n`,
    );
    const run = spawnSync(process.execPath, ['--import', 'tsx', runner], { encoding: 'utf8', cwd: PACKAGE_ROOT });
    const pid = Number(run.stdout.trim());

    expect(run.status).toBe(0);
    await waitUntilHealthy(`http://127.0.0.1:${port}/`, 20);
    expect(signalProcessTree(pid, 'SIGTERM')).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(await answers(`http://127.0.0.1:${port}/`)).toBe(false);
  }, 30_000);
});

describe('runEnvCommand with a log', () => {
  let directory: string;
  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'run-env-'));
  });
  afterEach(() => fs.rmSync(directory, { recursive: true, force: true }));

  it('keeps the output of up and down in the log, one after the other, and out of the console', async () => {
    const log = path.join(directory, 'env.log');

    await runEnvCommand(printing('image built'), log);
    await runEnvCommand(printing('container removed'), log);

    expect(fs.readFileSync(log, 'utf8')).toBe('image built\ncontainer removed\n');
  });

  it('names the command that failed, its output kept in the log for the run to show', async () => {
    const log = path.join(directory, 'env.log');

    const command = printing('port 3306 already allocated', 1);
    const failure = runEnvCommand(command, log);

    await expect(failure).rejects.toThrow(`"${command}" failed (code 1).`);
    expect(fs.readFileSync(log, 'utf8')).toBe('port 3306 already allocated\n');
  });
});

describe('teardownOnInterrupt', () => {
  it('tears the environment down then exits with code 130 when the run is interrupted', async () => {
    const steps: string[] = [];
    let stopWatching = (): void => undefined;
    const exited = new Promise<number>((resolve) => {
      stopWatching = teardownOnInterrupt(
        async () => {
          steps.push('démontage');
        },
        (code) => resolve(code),
      );
    });

    process.emit('SIGINT');

    expect(await exited).toBe(130);
    expect(steps).toEqual(['démontage']);
    stopWatching();
  });

  it('stops listening once the run has torn down by itself', () => {
    const before = process.listenerCount('SIGINT');
    const stopWatching = teardownOnInterrupt(async () => undefined, () => undefined);
    expect(process.listenerCount('SIGINT')).toBe(before + 1);
    stopWatching();
    expect(process.listenerCount('SIGINT')).toBe(before);
  });
});

describe('once', () => {
  it('tears down only once, even when asked by the run and by an interruption', async () => {
    let count = 0;
    const teardown = once(async () => {
      count += 1;
    });
    await Promise.all([teardown(), teardown()]);
    expect(count).toBe(1);
  });
});
