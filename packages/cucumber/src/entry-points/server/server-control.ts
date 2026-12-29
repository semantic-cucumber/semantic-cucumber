import { ServiceUnavailable } from '../../support/failures/service-unavailable';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import { createServer } from 'node:http';
import path from 'node:path';
import type { ServerClient } from './access/server-client';

/** How long a command waits for the server it started to answer. */
const START_TIMEOUT_MS = 15_000;

/**
 * Starts the one server detached from the command: with this command's own library and node, so it serves
 * at this version; its output goes to `logFile`, its cwd is the home folder — it holds no project's folder.
 */
export async function startDetachedServer(port: number, logFile: string, client: Pick<ServerClient, 'locate'>, cli: string = process.argv[1] ?? '', node: string = process.execPath): Promise<void> {
  const log = openedLog(logFile);
  const server = spawn(node, [cli, 'server', '--foreground', '--port', String(port)], { detached: true, stdio: ['ignore', log, log], cwd: os.homedir(), env: process.env });
  let ended = false;
  server.on('exit', () => (ended = true));
  server.on('error', () => (ended = true));
  server.unref();
  fs.closeSync(log);
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (!ended && Date.now() < deadline) {
    if ((await client.locate(port)) !== undefined) return;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new ServiceUnavailable(`The semantic-cucumber server did not answer on port ${port}; see ${logFile}.`);
}

function openedLog(logFile: string): number {
  try {
    fs.mkdirSync(path.dirname(logFile), { recursive: true });
    return fs.openSync(logFile, 'a');
  } catch {
    throw new ServiceUnavailable(`The semantic-cucumber server did not start: ${logFile} cannot be written.`);
  }
}

export async function portIsFree(port: number): Promise<boolean> {
  return (await nothingListensOn(port, '127.0.0.1')) && nothingListensOn(port, '::1');
}

function nothingListensOn(port: number, host: string): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = createServer();
    // A machine without IPv6 has no `::1` to be taken.
    probe.once('error', (error: NodeJS.ErrnoException) => resolve(error.code !== 'EADDRINUSE'));
    probe.listen(port, host, () => probe.close(() => resolve(true)));
  });
}
