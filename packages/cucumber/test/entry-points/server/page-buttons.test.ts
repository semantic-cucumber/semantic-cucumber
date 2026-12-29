import fs from 'node:fs';
import type { Server } from 'node:http';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../src/i18n';
import { runForegroundServer } from '../../../src/entry-points/server/foreground-server';
import { ServerClient } from '../../../src/entry-points/server/access/server-client';
import { RIGHT_HEADER } from '../../../src/report/shell/served/page-right';
import { delegatedRunner } from '../../../src/entry-points/server/runs/delegated-run';
import type { HubSurroundings, ProjectHub } from '../../../src/entry-points/server/project-hub';
import { launchOf } from '../../../src/workspace/registry/project-launch';
import { projectAddresses, type ProjectHomeAddresses } from '../../../src/report/pages/project/project-home-page';
import { HUB_ADDRESS } from '../../../src/report/pages/shared/hub/hub-view';
import { bareRepository, cloned, scratch, storeWith } from '../../workspace/sharing/hub-fixtures';
import { projectFolder } from './project-fixtures';

let root: string;
const servers: Server[] = [];

beforeEach(() => {
  root = scratch();
});

afterEach(async () => {
  const closing = servers.splice(0).map((server) => {
    const closed = new Promise((resolve) => server.close(resolve));
    // A followed run stream stays open: the server would otherwise wait for it to close.
    server.closeAllConnections();
    return closed;
  });
  await Promise.all(closing);
  fs.rmSync(root, { recursive: true, force: true });
});

const surroundings: HubSurroundings = {
  version: '1.2.0',
  registered: () => [],
  settings: () => ({ file: '/conf/config.json', port: 0 }),
  translate: createTranslator(CATALOGS.en, 'en'),
  locale: () => 'en',
  runnerOf: (launch) => delegatedRunner(launch, (folder) => path.join(folder, 'cli.js')),
};

const accessFile = (port: number): string => path.join(root, `server-${port}.json`);

/** What a page of the server at `url` sends: the key its ticket gave it. */
async function rightOfThePage(url: string): Promise<Record<string, string>> {
  const ticket = await new ServerClient(accessFile).ticket(Number(new URL(url).port));
  const answer = await fetch(new URL('/__semantic-cucumber/page-key', url), { method: 'POST', body: JSON.stringify({ ticket }) });
  return { [RIGHT_HEADER]: ((await answer.json()) as { key: string }).key };
}

function startServer(overrides: Partial<HubSurroundings> = {}): Promise<{ readonly url: string; readonly hub: ProjectHub }> {
  return new Promise((resolve) => {
    const started = runForegroundServer({
      port: 0,
      accessFile,
      hub: { ...surroundings, ...overrides },
      writeSetting: undefined,
      onUnreachable: (error) => { throw error; },
      onReady: (url) => resolve({ url, hub: started.hub }),
      exit: () => undefined,
    });
    servers.push(started.server);
  });
}

function confideProject(hub: ProjectHub, name: string, cliSource: string): ProjectHomeAddresses {
  const folder = projectFolder(root, name);
  fs.writeFileSync(path.join(folder, 'cli.js'), cliSource);
  return projectAddresses(hub.confide(launchOf(folder, { root: '.', rootGiven: false })));
}

// Each run ends by itself before vitest gives up on its test, so a failed test leaves no process behind. A run
// sets its exit code rather than exiting: an exit could cut the lines still on their way through the pipe.
const FAILING_RUN = "console.log('Raising the environment'); console.log('1 scenario failed'); process.exitCode = 1;";
const RUN_GOING_ON_UNTIL_TOLD = (signal: string): string =>
  "const fs = require('node:fs'); console.log('Raising the environment');" +
  'const bound = setTimeout(() => process.exit(3), 4000);' +
  `const wait = setInterval(() => { if (fs.existsSync(${JSON.stringify(signal)})) { console.log('1 scenario passed'); clearInterval(wait); clearTimeout(bound); } }, 10);`;
const RUN_THAT_TEARS_DOWN =
  'const bound = setTimeout(() => process.exit(3), 4000);' +
  "process.on('SIGINT', () => { console.log('tearing down'); process.exitCode = 130; clearTimeout(bound); });" +
  "console.log('started');";

interface StreamMessage {
  readonly event: string | null;
  readonly data: unknown;
}

function parsedStreamMessage(block: string): StreamMessage {
  return { event: /^event: (.*)$/m.exec(block)?.[1] ?? null, data: JSON.parse(/^data: (.*)$/m.exec(block)![1]!) };
}

/** Each call answers the messages received since the previous one, up to the one awaited. */
async function followRun(url: string, addresses: ProjectHomeAddresses) {
  const response = await fetch(new URL(addresses.runStream, url), { headers: await rightOfThePage(url) });
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let pending = '';
  const nextMessage = async (): Promise<StreamMessage> => {
    while (!pending.includes('\n\n')) {
      const chunk = await reader.read();
      if (chunk.done) throw new Error('The run stream ended before the message awaited');
      pending += chunk.value;
    }
    const end = pending.indexOf('\n\n');
    const block = pending.slice(0, end);
    pending = pending.slice(end + 2);
    return parsedStreamMessage(block);
  };
  return {
    messagesUntil: async (awaited: StreamMessage): Promise<StreamMessage[]> => {
      const received: StreamMessage[] = [];
      for (;;) {
        const message = await nextMessage();
        received.push(message);
        if (message.event === awaited.event && (awaited.data === undefined || isDeepStrictEqual(message.data, awaited.data))) return received;
      }
    },
    close: () => void reader.cancel(),
  };
}

const RUN_END: StreamMessage = { event: 'done', data: undefined };

// The server acts only on a request from its own pages, which a browser tells by the origin it sends.
async function postFromThePage(url: string, address: string, body?: unknown): Promise<Response> {
  return fetch(new URL(address, url), {
    method: 'POST',
    headers: { ...(await rightOfThePage(url)), origin: new URL(url).origin },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

describe("the run button of a project's page", () => {
  it('streams the lines the project’s run prints to the page following it, then says how the run ended', async () => {
    const { url, hub } = await startServer();
    const signal = path.join(root, 'go-on');
    const addresses = confideProject(hub, 'orders', RUN_GOING_ON_UNTIL_TOLD(signal));

    const started = await postFromThePage(url, addresses.run);
    const stream = await followRun(url, addresses);
    const beforeSignal = await stream.messagesUntil({ event: null, data: { line: 'Raising the environment\n' } });
    fs.writeFileSync(signal, '');
    const afterSignal = await stream.messagesUntil(RUN_END);
    stream.close();

    expect(started.status).toBe(202);
    expect(beforeSignal).toEqual([{ event: null, data: { line: 'Raising the environment\n' } }]);
    expect(afterSignal).toEqual([
      { event: null, data: { line: '1 scenario passed\n' } },
      { event: 'done', data: { success: true } },
    ]);
  });

  it('replays the whole run to a page opened after it ended', async () => {
    const { url, hub } = await startServer();
    const addresses = confideProject(hub, 'orders', FAILING_RUN);
    await postFromThePage(url, addresses.run);
    const first = await followRun(url, addresses);
    await first.messagesUntil(RUN_END);
    first.close();

    const late = await followRun(url, addresses);
    const replayed = await late.messagesUntil(RUN_END);
    late.close();

    expect(replayed).toEqual([
      { event: null, data: { line: 'Raising the environment\n' } },
      { event: null, data: { line: '1 scenario failed\n' } },
      { event: 'done', data: { success: false } },
    ]);
  });

  // On Windows the run is asked to stop over a channel this run does not listen to.
  it.skipIf(process.platform === 'win32')('refuses a second run while one goes on, and stops it gently, its environment torn down', async () => {
    const { url, hub } = await startServer();
    const addresses = confideProject(hub, 'orders', RUN_THAT_TEARS_DOWN);
    await postFromThePage(url, addresses.run);
    const stream = await followRun(url, addresses);
    // Stopped before it listens for the interruption, the run would end without tearing down.
    await stream.messagesUntil({ event: null, data: { line: 'started\n' } });

    const second = await postFromThePage(url, addresses.run);
    const stopped = await postFromThePage(url, addresses.stop);
    const messages = await stream.messagesUntil(RUN_END);
    stream.close();

    expect(second.status).toBe(409);
    expect(stopped.status).toBe(202);
    expect(messages).toEqual([
      { event: 'stopping', data: { forced: false } },
      { event: null, data: { line: 'tearing down\n' } },
      { event: 'done', data: { success: false, stopped: 'gentle' } },
    ]);
  });
});

describe("the publish button of an application's page", () => {
  it('sends the services the machine keeps to the repository their files declare, with the pages when asked for', async () => {
    const repository = bareRepository(root);
    const api = path.join(root, 'api');
    fs.mkdirSync(api);
    fs.writeFileSync(path.join(api, 'semantic-cucumber.json'), JSON.stringify({ application: 'Marketplace', hub: repository }));
    const { url } = await startServer({
      registered: () => [{ path: api, name: 'api' }],
      store: storeWith(root, 'api', ['a1']),
      hubSite: (clone) => fs.writeFileSync(path.join(clone, 'index.html'), '<h1>Marketplace</h1>'),
    });

    const published = await postFromThePage(url, `${HUB_ADDRESS}/publish`, { owner: { kind: 'application', name: 'Marketplace' }, pages: true });

    expect(published.status).toBe(200);
    const clone = cloned(repository, root);
    expect(fs.existsSync(path.join(clone, 'projects', 'api', 'project.json'))).toBe(true);
    expect(fs.readFileSync(path.join(clone, 'index.html'), 'utf8')).toBe('<h1>Marketplace</h1>');
  });
});
