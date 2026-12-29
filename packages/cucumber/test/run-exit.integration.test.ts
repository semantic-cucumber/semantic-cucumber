import { spawn } from 'node:child_process';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { freePort } from './cli-scenarios/run-environment-project';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const suite = path.join(packageRoot, 'test/fixtures/open-handle-suite');
const bin = path.join(packageRoot, 'bin/semantic-cucumber.js');

const GIVE_UP_AFTER_MS = 45_000;

function runUntilExit(args: readonly string[], env: NodeJS.ProcessEnv = process.env): Promise<number | 'still running'> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [bin, ...args], { cwd: packageRoot, stdio: 'ignore', env });
    const giveUp = setTimeout(() => {
      child.kill('SIGKILL');
      resolve('still running');
    }, GIVE_UP_AFTER_MS);
    child.on('exit', (code) => {
      clearTimeout(giveUp);
      resolve(code ?? 1);
    });
  });
}

// The suite kept a connection open, and `run --no-serve` never ended once the report was written.
describe('run --no-serve on a suite that keeps a handle open', () => {
  it('ends once the report is written, with the code of the run', async () => {
    const reports = fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-run-exit-'));

    const outcome = await runUntilExit(['run', '--root', suite, '--reports', reports, '--no-serve']);

    expect(outcome).toBe(0);
    expect(fs.existsSync(path.join(reports, 'semantic-report.html'))).toBe(true);
    fs.rmSync(reports, { recursive: true, force: true });
  }, GIVE_UP_AFTER_MS + 5_000);
});

function somethingListensOn(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect(port, '127.0.0.1');
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });
}

// Out of a terminal run writes the report without serving it and ends by itself, so a CI step that
// calls run with no option never hangs on a server nor leaves one behind. stdio 'ignore' gives a stdout that is not a
// terminal, and CI is unset so that the terminal alone decides.
describe('run with no serving option, out of a terminal', () => {
  it('ends once the report is written, with the code of the run, and serves nothing', async () => {
    const reports = fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-run-exit-'));
    const port = await freePort();
    try {
      const outcome = await runUntilExit(['run', '--root', suite, '--reports', reports, '--port', String(port)], { ...process.env, CI: undefined });

      expect(outcome).toBe(0);
      expect(fs.existsSync(path.join(reports, 'semantic-report.html'))).toBe(true);
      expect(await somethingListensOn(port)).toBe(false);
    } finally {
      fs.rmSync(reports, { recursive: true, force: true });
    }
  }, GIVE_UP_AFTER_MS + 5_000);
});
