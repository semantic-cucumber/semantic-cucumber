import { CATALOGS, createTranslator } from '../../../src/i18n';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer, type Server } from 'node:http';
import { readServerAccess } from '../../../src/entry-points/server/access/server-access-file';
import { ServerClient } from '../../../src/entry-points/server/access/server-client';
import { ServiceUnavailable } from '../../../src/support/failures/service-unavailable';
import { runForegroundServer } from '../../../src/entry-points/server/foreground-server';

const servers: Server[] = [];
let state: string;
const accessFile = (port: number): string => path.join(state, `server-${port}.json`);
const client = new ServerClient(accessFile);

beforeEach(() => {
  state = fs.mkdtempSync(path.join(os.tmpdir(), 'foreground-server-'));
});
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))));
  fs.rmSync(state, { recursive: true, force: true });
});

function start(clock: { now: number }, exits: string[], port = 0) {
  return new Promise<string>((resolve) => {
    const { server } = runForegroundServer({
      port,
      accessFile,
      hub: {
        version: '1.2.0',
        registered: () => [],
        settings: () => ({ file: '/conf/config.json', port: 0 }),
        translate: createTranslator(CATALOGS.en, 'en'),
        locale: () => 'en',
        runnerOf: () => ({ run: async () => true }),
      },
      writeSetting: undefined,
      onUnreachable: (error) => { throw error; },
      onReady: resolve,
      exit: (reason) => exits.push(reason),
      now: () => clock.now,
      idleLimitMs: 1000,
      checkEveryMs: 10,
    });
    servers.push(server);
  });
}

describe('the detached server', () => {
  it('stops by itself once nobody read it for the idle time', async () => {
    const clock = { now: 0 };
    const exits: string[] = [];
    await start(clock, exits);

    clock.now = 999;
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(exits).toEqual([]);
    clock.now = 1000;
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(exits[0]).toBe('idle');
  });

  it('stops when asked, answering the projects a server taking over must confide again', async () => {
    const exits: string[] = [];
    const url = await start({ now: 0 }, exits);

    const stopping = client.stop(Number(new URL(url).port));
    await new Promise((resolve) => setTimeout(resolve, 80));
    await Promise.all(servers.splice(0).map((server) => (server.closeAllConnections(), new Promise((resolve) => server.close(resolve)))));

    expect(await stopping).toEqual([]);
    expect(exits).toEqual(['stopped']);
  });

  it('says it cannot be reached, naming the file, when its access cannot be written', async () => {
    const blocked = path.join(state, 'not-a-folder');
    fs.writeFileSync(blocked, '');
    const unreachable = await new Promise<Error>((resolve, reject) => {
      const { server } = runForegroundServer({
        port: 0,
        accessFile: () => path.join(blocked, 'server.json'),
        hub: { version: '1.2.0', registered: () => [], settings: () => ({ file: '', port: 0 }), translate: createTranslator(CATALOGS.en, 'en'), locale: () => 'en', runnerOf: () => ({ run: async () => true }) },
        writeSetting: undefined,
        onUnreachable: resolve,
        onReady: () => reject(new Error('It said it was ready')),
        exit: () => undefined,
      });
      servers.push(server);
    });

    expect(unreachable).toBeInstanceOf(ServiceUnavailable);
    expect(unreachable.message).toContain(path.join(blocked, 'server.json'));
  });

  it('leaves its access under the port it really listens on, before it says it listens, and takes it back when it stops', async () => {
    const taken = createServer();
    servers.push(taken);
    await new Promise<void>((resolve) => taken.listen(0, '127.0.0.1', resolve));
    const { port: asked } = taken.address() as { port: number };

    const url = await start({ now: 0 }, [], asked);
    const port = Number(new URL(url).port);

    expect(port).not.toBe(asked);
    expect(readServerAccess(accessFile(port), port)?.pid).toBe(process.pid);
    expect(fs.existsSync(accessFile(asked))).toBe(false);

    await client.stop(port).catch(() => undefined);
    expect(fs.existsSync(accessFile(port))).toBe(false);
  }, 10_000);
});
