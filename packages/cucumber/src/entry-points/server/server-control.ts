import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import { createServer } from 'node:http';
import path from 'node:path';
import { CONTROL_ROUTE } from './project-hub';
import { locateServer } from './hub-client';
import type { ProjectLaunch } from '../../workspace/registry/project-launch';

/** How long a command waits for the server it started to answer. */
const START_TIMEOUT_MS = 15_000;

/**
 * Starts the one server detached from the command: with this command's own library and node, so it serves
 * at this version; its output goes to `logFile`, its cwd is the home folder — it holds no project's folder.
 */
export async function startDetachedServer(port: number, logFile: string, cli: string = process.argv[1] ?? '', node: string = process.execPath): Promise<void> {
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  const log = fs.openSync(logFile, 'a');
  spawn(node, [cli, 'server', '--foreground', '--port', String(port)], { detached: true, stdio: ['ignore', log, log], cwd: os.homedir(), env: process.env }).unref();
  fs.closeSync(log);
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if ((await locateServer(port)) !== undefined) return;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`The semantic-cucumber server did not answer on port ${port}; see ${logFile}.`);
}

/** Asks the server on `port` to stop; answers the projects it served, for a server taking over. */
export async function stopServer(port: number): Promise<ProjectLaunch[] | undefined> {
  try {
    const response = await fetch(`http://127.0.0.1:${port}${CONTROL_ROUTE}/stop`, { method: 'POST' });
    if (!response.ok) return undefined;
    const { launches } = (await response.json()) as { launches: ProjectLaunch[] };
    // The port frees once the old server is gone: the new one must not land on the next port instead.
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline && (await locateServer(port)) !== undefined) await new Promise((resolve) => setTimeout(resolve, 100));
    return launches;
  } catch {
    return undefined;
  }
}

export function portIsFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = createServer();
    probe.once('error', () => resolve(false));
    probe.listen(port, '127.0.0.1', () => probe.close(() => resolve(true)));
  });
}
