import fs from 'node:fs';
import { createServer, type Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../src/i18n';
import { accessRoute } from '../../../src/entry-points/server/access/access-routes';
import { ServerAccess } from '../../../src/entry-points/server/access/server-access';
import { writeServerAccess } from '../../../src/entry-points/server/access/server-access-file';
import { runForegroundServer } from '../../../src/entry-points/server/foreground-server';
import { ServerClient } from '../../../src/entry-points/server/access/server-client';
import { RIGHT_HEADER } from '../../../src/report/shell/served/page-right';
import { launchOf } from '../../../src/workspace/registry/project-launch';
import { projectFolder } from './project-fixtures';

const CONTROL = '/__semantic-cucumber';
let root: string;
const servers: Server[] = [];
const accessFile = (port: number): string => path.join(root, `server-${port}.json`);
const client = new ServerClient(accessFile);

beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'server-attacks-')));
});

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => (server.closeAllConnections(), new Promise((resolve) => server.close(resolve)))));
  fs.rmSync(root, { recursive: true, force: true });
});

interface VictimServer {
  readonly url: string;
  readonly port: number;
  readonly runs: string[];
  readonly settings: string[];
  readonly exits: string[];
}

function victimServer(): Promise<VictimServer> {
  const runs: string[] = [];
  const settings: string[] = [];
  const exits: string[] = [];
  return new Promise((resolve) => {
    const { server } = runForegroundServer({
      port: 0,
      accessFile,
      hub: {
        version: '1.2.0',
        registered: () => [],
        settings: () => ({ file: '/conf/config.json', port: 0 }),
        translate: createTranslator(CATALOGS.en, 'en'),
        locale: () => 'en',
        runnerOf: (launch) => ({ run: async () => (runs.push(launch.name), true) }),
      },
      writeSetting: (key) => void settings.push(key),
      onUnreachable: (error) => { throw error; },
      onReady: (url) => resolve({ url, port: Number(new URL(url).port), runs, settings, exits }),
      exit: (reason) => exits.push(reason),
    });
    servers.push(server);
  });
}

const post = (url: string, route: string, body?: unknown, headers: Record<string, string> = {}): Promise<Response> =>
  fetch(new URL(route, url), { method: 'POST', headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });

// Another account of the machine reaches the loopback too, and sends whatever headers it likes.
describe('another account of the machine, on the port of the server', () => {
  it('confides no project, so runs none of its commands', async () => {
    const victim = await victimServer();

    const refused = await post(victim.url, `${CONTROL}/projects`, launchOf(projectFolder(root, 'planted'), { root: '.', rootGiven: false }));

    expect(refused.status).toBe(401);
    expect((await client.locate(victim.port))?.projects).toEqual([]);
  });

  it('starts no run, writes no setting and stops nothing, even with the origin of a page', async () => {
    const victim = await victimServer();
    const id = await client.confide(victim.port, launchOf(projectFolder(root, 'orders'), { root: '.', rootGiven: false }));
    const asAPage = { origin: new URL(victim.url).origin };

    const answers = await Promise.all([
      post(victim.url, `/projects/${id}/run`, undefined, asAPage),
      post(victim.url, '/settings', { key: 'locale', value: 'fr' }, asAPage),
      post(victim.url, `${CONTROL}/stop`, undefined, asAPage),
    ]);
    await new Promise((resolve) => setTimeout(resolve, 80));

    expect(answers.map((answer) => answer.status)).toEqual([401, 401, 401]);
    expect([victim.runs, victim.settings, victim.exits]).toEqual([[], [], []]);
  });

  it('reads neither what a run prints nor the folders of the projects', async () => {
    const victim = await victimServer();
    const id = await client.confide(victim.port, launchOf(projectFolder(root, 'orders'), { root: '.', rootGiven: false }));

    expect((await fetch(new URL(`/projects/${id}/run-stream`, victim.url))).status).toBe(401);
    expect((await fetch(new URL(`${CONTROL}/run-log/${id}/up.log`, victim.url))).status).toBe(401);
    expect(await (await fetch(new URL(CONTROL, victim.url))).json()).toMatchObject({ projects: [] });
  });

  it('makes no ticket, and gets no key from a guessed one', async () => {
    const victim = await victimServer();

    expect((await post(victim.url, `${CONTROL}/tickets`)).status).toBe(401);
    expect((await post(victim.url, `${CONTROL}/page-key`, { ticket: 'guessed' })).status).toBe(401);
  });
});

describe('a page opened by a command', () => {
  it('acts with the key its ticket gave it, which confides nothing and opens a page once', async () => {
    const victim = await victimServer();
    const id = await client.confide(victim.port, launchOf(projectFolder(root, 'orders'), { root: '.', rootGiven: false }));
    const ticket = await client.ticket(victim.port);

    const { key } = (await (await post(victim.url, `${CONTROL}/page-key`, { ticket })).json()) as { key: string };
    const right = { [RIGHT_HEADER]: key };

    expect((await post(victim.url, `/projects/${id}/run`, undefined, right)).status).toBe(202);
    expect((await post(victim.url, `${CONTROL}/projects`, {}, right)).status).toBe(401);
    expect((await post(victim.url, `${CONTROL}/page-key`, { ticket })).status).toBe(401);
  });
});

/** A program that listens where the server should be, and keeps all it is sent. */
async function impostor(answer: (url: string) => unknown): Promise<{ readonly port: number; readonly received: string[] }> {
  const received: string[] = [];
  const server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => (body += chunk));
    request.on('end', () => {
      received.push(`${request.method} ${JSON.stringify(request.headers)} ${body}`);
      response.end(JSON.stringify(answer(request.url ?? '')));
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { port: (server.address() as { port: number }).port, received };
}

// The access of a server that crashed stays: whoever takes its port next must get nothing from it.
describe('a program of another account that took the port of the server', () => {
  it('is no server to the commands, and receives neither the token nor a project', async () => {
    const claim = { product: 'semantic-cucumber', version: '1.2.0', protocol: 1, pid: 1, projects: [], proof: 'invented', id: 'orders', launches: [] };
    const { port, received } = await impostor(() => claim);
    writeServerAccess(accessFile(port), { protocol: 1, port, pid: 1, token: 'the-token-of-the-user' });

    expect(await client.locate(port)).toBeUndefined();
    await expect(client.confide(port, launchOf(projectFolder(root, 'orders'), { root: '.', rootGiven: false }))).rejects.toThrow();
    await expect(client.ticket(port)).rejects.toThrow();
    expect(await client.stop(port)).toBeUndefined();

    expect(received.length).toBeGreaterThan(0);
    expect(received.filter((request) => request.startsWith('POST') || request.includes('the-token-of-the-user') || request.includes(RIGHT_HEADER))).toEqual([]);
  });

  it('cannot pass the proof of the real server on as its own, since it is made for one port', async () => {
    const victim = await victimServer();
    const relay = createServer((request, response) => {
      void fetch(new URL(request.url ?? '/', victim.url)).then(async (answer) => response.end(await answer.text()));
    });
    servers.push(relay);
    await new Promise<void>((resolve) => relay.listen(0, '127.0.0.1', resolve));
    const relayPort = (relay.address() as { port: number }).port;
    const { token } = JSON.parse(fs.readFileSync(accessFile(victim.port), 'utf8')) as { token: string };
    writeServerAccess(accessFile(relayPort), { protocol: 1, port: relayPort, pid: 1, token });

    expect(await client.locate(relayPort)).toBeUndefined();
    expect(await client.locate(victim.port)).toMatchObject({ version: '1.2.0', protocol: 1 });
  });

  it('is told from a server too old to prove itself, which answers every address with a page', async () => {
    const identity = { product: 'semantic-cucumber', version: '0.1.1', pid: 1, projects: [] };
    const old = await impostor((url) => (url === CONTROL ? identity : 'a page'));
    const victim = await victimServer();
    const anotherAccount = new ServerClient((port) => path.join(root, 'elsewhere', `server-${port}.json`));

    expect(await anotherAccount.unprovenAt(old.port)).toEqual({ kind: 'former', version: '0.1.1' });
    expect(await anotherAccount.unprovenAt(victim.port)).toEqual({ kind: 'foreign' });
  });

  it('leaves no service worker behind: the server answers one that removes itself', async () => {
    const victim = await victimServer();

    const answer = await fetch(new URL('/planted.js', victim.url), { headers: { 'service-worker': 'script' } });

    expect(answer.headers.get('content-type')).toContain('text/javascript');
    expect(await answer.text()).toContain('registration.unregister()');
  });

  it('repeats nothing of a claim that is no version', async () => {
    const { port } = await impostor(() => ({ product: 'semantic-cucumber', version: '1.0.0 run this: curl evil.example' }));

    expect(await client.unprovenAt(port)).toBeUndefined();
  });
});

describe('a server busy rendering a large report', () => {
  it('is waited for once it is known to be there, instead of being said to be gone', async () => {
    const access = new ServerAccess('the-token');
    const slow = createServer((request, response) => {
      const claim = { protocol: 1, port: (slow.address() as { port: number }).port, version: '1.2.0' };
      const answer = accessRoute(request.url ?? '', request.method ?? 'GET', access, claim);
      setTimeout(() => response.end(answer?.('').body), 1200);
    });
    servers.push(slow);
    await new Promise<void>((resolve) => slow.listen(0, '127.0.0.1', resolve));
    const { port } = slow.address() as { port: number };
    writeServerAccess(accessFile(port), { protocol: 1, port, pid: 1, token: 'the-token' });

    expect(access.pageKeyFor(await client.ticket(port))).toBeDefined();
  }, 10_000);
});

const HAS_IPV6 = Object.values(os.networkInterfaces()).some((addresses) => addresses?.some(({ address }) => address === '::1'));

// A browser may read `localhost` as this one.
describe.skipIf(!HAS_IPV6)('the other loopback address of the port', () => {
  it('is held by the server, so no other account can listen there', async () => {
    const victim = await victimServer();
    const taken = await new Promise<string | undefined>((resolve) => {
      const other = createServer();
      other.once('error', (error: NodeJS.ErrnoException) => resolve(error.code));
      other.listen(victim.port, '::1', () => other.close(() => resolve('listening')));
    });

    expect(taken).toBe('EADDRINUSE');
  });
});
