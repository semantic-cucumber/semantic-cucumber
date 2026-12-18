import fs from 'node:fs';
import { createServer, type Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { CATALOGS, createTranslator } from '../../../src/i18n';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { serveReport } from '../../../src/entry-points/server/serve';
import { confideProject, locateServer } from '../../../src/entry-points/server/hub-client';
import { ProjectHub } from '../../../src/entry-points/server/project-hub';
import { launchOf } from '../../../src/workspace/registry/project-launch';
import { serveProject, type ServeProjectDependencies } from '../../../src/entry-points/server/serve-project';

let project: string;
const servers: Server[] = [];

beforeEach(() => {
  project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-cucumber-greffe-')));
  fs.mkdirSync(path.join(project, 'features'));
  fs.writeFileSync(path.join(project, 'package.json'), JSON.stringify({ name: 'front' }));
});

afterEach(async () => {
  fs.rmSync(project, { recursive: true, force: true });
  await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))));
});

function dependencies(
  browser: ServeProjectDependencies['browser'],
  announced: string[],
  notes: string[] = [],
  { version = '1.2.0', registered = () => [] }: Partial<Pick<ServeProjectDependencies, 'version' | 'registered'>> = {},
): ServeProjectDependencies {
  return {
    browser,
    port: 4242,
    version,
    translate: createTranslator(CATALOGS.en, 'en'),
    locale: () => 'en',
    registered,
    settings: () => ({ file: '/conf/config.json', port: 4242 }),
    writeSetting: () => undefined,
    onPortTaken: () => undefined,
    announce: (url) => announced.push(url),
    note: (message) => notes.push(message),
    logFile: '/state/server.log',
  };
}

/** A machine with servers on some ports, others taken by other programs, the rest free. */
function machine(servers: Record<number, string>, taken: number[] = [], showing: string[] = []) {
  const events: string[] = [];
  const confided: Record<number, string[]> = {};
  const nodes: Record<string, string | undefined> = {};
  const running = { ...servers };
  const browser = {
    open: (url: string) => events.push(`open ${url}`),
    serve: () => events.push('serve in process'),
    locate: async (port: number) => (running[port] === undefined ? undefined : { product: 'semantic-cucumber' as const, version: running[port]!, pid: port, projects: [] }),
    confide: async (port: number, launch: { name: string; node?: string }) => ((confided[port] ??= []).push(launch.name), (nodes[launch.name] = launch.node), launch.name),
    start: async (port: number) => {
      events.push(`start ${port}`);
      running[port] = 'mine';
    },
    stop: async (port: number) => {
      events.push(`stop ${port}`);
      delete running[port];
      return [
        { path: '/elsewhere/back', name: 'back', node: '/tmp/not-node' } as never,
        { path: '/elsewhere/unknown', name: 'unknown' } as never,
      ];
    },
    free: async (port: number) => running[port] === undefined && !taken.includes(port),
    showing: async (_port: number, id: string) => showing.includes(id),
  };
  return { browser, events, confided, nodes };
}

describe('a launch on the one server', () => {
  const front = () => launchOf(project, { root: '.', rootGiven: false });

  it('confides its project to a server of the same version, and serves nothing itself', async () => {
    const { browser, events, confided } = machine({ 4242: '1.2.0' });
    const announced: string[] = [];

    await serveProject(front(), 'home', true, dependencies(browser, announced));

    expect(confided).toEqual({ 4242: ['front'] });
    expect(announced).toEqual(['http://localhost:4242/projects/front/home']);
    expect(events).toEqual(['open http://localhost:4242/projects/front/home']);
  });

  it('opens no second tab when one shows the project already, which reloads by itself', async () => {
    const { browser, events } = machine({ 4242: '1.2.0' }, [], ['front']);

    await serveProject(front(), 'home', true, dependencies(browser, []));

    expect(events).toEqual([]);
  });

  it('opens a tab for its project when the tab open shows another one', async () => {
    const { browser, events } = machine({ 4242: '1.2.0' }, [], ['back']);

    await serveProject(front(), 'home', true, dependencies(browser, []));

    expect(events).toEqual(['open http://localhost:4242/projects/front/home']);
  });

  it('confides to an older compatible server, which reads what it writes', async () => {
    const { browser, events } = machine({ 4242: '1.4.0' });

    await serveProject(front(), 'report', false, dependencies(browser, []));

    expect(events).toEqual([]);
  });

  it('takes over from an older compatible server, the projects it served kept as the registry launched them', async () => {
    const { browser, events, confided, nodes } = machine({ 4242: '1.1.0' });
    const notes: string[] = [];
    const registered = () => [{ path: '/elsewhere/back', name: 'back', launch: { path: '/elsewhere/back', name: 'back', node: '/usr/local/bin/node' } as never }];

    await serveProject(front(), 'report', false, dependencies(browser, [], notes, { registered }));

    expect(events).toEqual(['stop 4242', 'start 4242']);
    expect(confided).toEqual({ 4242: ['back', 'front'] });
    expect(nodes.back).toBe('/usr/local/bin/node');
    expect(notes).toEqual(["This project's library (1.2.0) is more recent than the server's (1.1.0), so its server replaces the old one and goes on serving the projects that one served."]);
  });

  it('starts a server of its own beside an incompatible one, and says why', async () => {
    const { browser, events, confided } = machine({ 4242: '2.0.0' });
    const notes: string[] = [];

    await serveProject(front(), 'report', false, dependencies(browser, [], notes));

    expect(events).toEqual(['start 4243']);
    expect(confided).toEqual({ 4243: ['front'] });
    expect(notes[0]).toBe('The server already running is on version 2.0.0, which cannot serve version 1.2.0: this project gets its own server, on port 4243.');
  });

  it('starts the server in the background when none runs, past a port another program holds', async () => {
    const { browser, events } = machine({}, [4242]);
    const notes: string[] = [];

    await serveProject(front(), 'report', false, dependencies(browser, [], notes));

    expect(events).toEqual(['start 4243']);
    expect(notes[0]).toContain('runs in the background on port 4243');
  });

  it('serves in its own process in a world that cannot start a detached server', async () => {
    const opened: string[] = [];
    const announced: string[] = [];
    const browser = {
      open: (url: string) => opened.push(url),
      serve: (_render: unknown, onReady: (url: string) => void) => onReady('http://localhost:4242/'),
    };

    await serveProject(front(), 'report', false, dependencies(browser, announced));

    expect(announced).toEqual(['http://localhost:4242/projects/front/']);
    expect(opened).toEqual([]);
  });
});

describe('the dialogue with the server, over the network', () => {
  it('finds the server on its port, and confides a project to it', async () => {
    const hub = new ProjectHub({
      version: '1.2.0',
      registered: () => [],
      settings: () => ({ file: '/conf/config.json', port: 0 }),
      translate: createTranslator(CATALOGS.en, 'en'),
      locale: () => 'en',
      runnerOf: () => ({ run: async () => true }),
    });
    const url = await new Promise<string>((resolve) => {
      servers.push(serveReport((route) => hub.render(route), resolve, { control: (route, method) => hub.control(route, method) }));
    });
    const port = Number(new URL(url).port);

    expect(await locateServer(port)).toMatchObject({ product: 'semantic-cucumber', version: '1.2.0' });
    expect(await confideProject(port, launchOf(project, { root: '.', rootGiven: false }))).toBe('front');
    expect(hub.identity().projects).toEqual([project]);
  });

  it('takes another program on the port for no server', async () => {
    const other = createServer((_request, response) => response.end('<html>not us</html>'));
    servers.push(other);
    await new Promise<void>((resolve) => other.listen(0, '127.0.0.1', resolve));
    const address = other.address();

    expect(await locateServer(typeof address === 'object' && address !== null ? address.port : 0)).toBeUndefined();
  });
});

describe('a run written without being served', () => {
  it('tells the compatible server running, never starting one', async () => {
    const { confideIfServed } = await import('../../../src/entry-points/server/serve-project');
    const running = machine({ 4243: '1.2.0' });
    await confideIfServed(launchOf(project, { root: '.', rootGiven: false }), running.browser, 4242, '1.2.0');
    expect(running.confided).toEqual({ 4243: ['front'] });

    const none = machine({});
    await confideIfServed(launchOf(project, { root: '.', rootGiven: false }), none.browser, 4242, '1.2.0');
    expect(none.events).toEqual([]);
  });
});
