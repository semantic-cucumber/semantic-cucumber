import { CATALOGS, createTranslator } from '../../../src/i18n';
import { afterEach, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import { runForegroundServer } from '../../../src/entry-points/server/foreground-server';

const servers: Server[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))));
});

function start(clock: { now: number }, exits: string[]) {
  return new Promise<string>((resolve) => {
    const { server } = runForegroundServer({
      port: 0,
      hub: {
        version: '1.2.0',
        registered: () => [],
        settings: () => ({ file: '/conf/config.json', port: 0 }),
        translate: createTranslator(CATALOGS.en, 'en'),
        locale: () => 'en',
        runnerOf: () => ({ run: async () => true }),
      },
      writeSetting: undefined,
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

    const response = await fetch(new URL('/__semantic-cucumber/stop', url), { method: 'POST' });
    await new Promise((resolve) => setTimeout(resolve, 80));

    expect(await response.json()).toEqual({ launches: [] });
    expect(exits).toEqual(['stopped']);
  });
});
