import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CATALOGS, createTranslator } from '../../../src/i18n';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { launchOf } from '../../../src/workspace/registry/project-launch';
import { serveProject, type ServeProjectDependencies } from '../../../src/entry-points/server/serve-project';

let project: string;

beforeEach(() => {
  project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-cucumber-greffe-')));
  fs.mkdirSync(path.join(project, 'features'));
  fs.writeFileSync(path.join(project, 'package.json'), JSON.stringify({ name: 'front' }));
});

afterEach(() => fs.rmSync(project, { recursive: true, force: true }));

function dependencies(
  browser: ServeProjectDependencies['browser'],
  announced: string[],
  notes: string[] = [],
  { version = '1.2.0', registered = () => [], inATerminal = false }: Partial<Pick<ServeProjectDependencies, 'version' | 'registered' | 'inATerminal'>> = {},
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
    openingFile: (port, page) => path.join(project, `opening-${port}${page.replaceAll('/', '-')}.html`),
    inATerminal,
  };
}

interface MachineWorld {
  readonly taken?: readonly number[];
  readonly showing?: readonly string[];
  /** Servers that refuse to stop. */
  readonly staying?: readonly number[];
  /** Servers too old to prove themselves, by port. */
  readonly former?: Readonly<Record<number, string>>;
  /** Servers of another account, by port. */
  readonly foreign?: readonly number[];
  readonly ticketless?: boolean;
  readonly protocol?: number;
}

/** A machine with servers on some ports, others taken by other programs, the rest free. */
function machine(servers: Record<number, string>, { taken = [], showing = [], staying = [], former = {}, foreign = [], ticketless = false, protocol = 1 }: MachineWorld = {}) {
  const events: string[] = [];
  const confided: Record<number, string[]> = {};
  const nodes: Record<string, string | undefined> = {};
  const running = { ...servers };
  let tickets = 0;
  const browser = {
    open: (file: string) => events.push(`open ${addressOpenedBy(file)}`),
    serve: () => events.push('serve in process'),
    locate: async (port: number) => (running[port] === undefined ? undefined : { product: 'semantic-cucumber' as const, version: running[port]!, protocol, pid: port, projects: [] }),
    confide: async (port: number, launch: { name: string; node?: string }) => ((confided[port] ??= []).push(launch.name), (nodes[launch.name] = launch.node), launch.name),
    start: async (port: number) => {
      events.push(`start ${port}`);
      running[port] = 'mine';
    },
    stop: async (port: number) => {
      if (staying.includes(port)) return undefined;
      events.push(`stop ${port}`);
      delete running[port];
      return [
        { path: '/elsewhere/back', name: 'back', node: '/tmp/not-node' } as never,
        { path: '/elsewhere/unknown', name: 'unknown' } as never,
      ];
    },
    free: async (port: number) => running[port] === undefined && former[port] === undefined && !foreign.includes(port) && !taken.includes(port),
    unproven: async (port: number) => (foreign.includes(port) ? ({ kind: 'foreign' } as const) : former[port] === undefined ? undefined : ({ kind: 'former', version: former[port]! } as const)),
    ticket: async () => {
      if (ticketless) throw new Error('The server is busy');
      return `ticket-${(tickets += 1)}`;
    },
    showing: async (_port: number, id: string) => showing.includes(id),
  };
  return { browser, events, confided, nodes };
}

/** Where the browser goes from what it was told to open, its ticket left out. */
function addressOpenedBy(file: string): string {
  const address = process.platform === 'win32' ? file : (JSON.parse(/location\.replace\((".*?")\)/.exec(fs.readFileSync(file, 'utf8'))![1]!) as string);
  const { origin, searchParams, hash } = new URL(address);
  expect(hash).toMatch(/^#ticket-\d+$/);
  return `${origin}${searchParams.get('to')}`;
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
    const { browser, events } = machine({ 4242: '1.2.0' }, { showing: ['front'] });

    await serveProject(front(), 'home', true, dependencies(browser, []));

    expect(events).toEqual([]);
  });

  it('opens a tab for its project when the tab open shows another one', async () => {
    const { browser, events } = machine({ 4242: '1.2.0' }, { showing: ['back'] });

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

  it('starts a server of its own beside one that speaks another protocol', async () => {
    const { browser, events } = machine({ 4242: '1.2.0' }, { protocol: 2 });

    await serveProject(front(), 'report', false, dependencies(browser, []));

    expect(events).toEqual(['start 4243']);
  });

  it('starts beside an older server that refuses to stop, instead of waiting for its port', async () => {
    const { browser, events } = machine({ 4242: '1.1.0' }, { staying: [4242] });

    await serveProject(front(), 'report', false, dependencies(browser, []));

    expect(events).toEqual(['start 4243']);
  });

  it('starts beside a server too old to prove itself, says so, and sends it nothing', async () => {
    const { browser, events, confided } = machine({}, { former: { 4242: '0.1.1' } });
    const notes: string[] = [];

    await serveProject(front(), 'report', false, dependencies(browser, [], notes));

    expect(events).toEqual(['start 4243']);
    expect(confided).toEqual({ 4243: ['front'] });
    expect(notes[0]).toContain('A server of version 0.1.1 is still running.');
  });

  it('starts beside the server of another account, without calling it old', async () => {
    const { browser, events } = machine({}, { foreign: [4242] });
    const notes: string[] = [];

    await serveProject(front(), 'report', false, dependencies(browser, [], notes));

    expect(events).toEqual(['start 4243']);
    expect(notes[0]).toBe('A semantic-cucumber server that is not yours is already running. This project gets its own server, on port 4243.');
  });

  it('gives the bare address when the server gives no ticket: the project is served all the same', async () => {
    const announced: string[] = [];

    await serveProject(front(), 'home', false, dependencies(machine({ 4242: '1.2.0' }, { ticketless: true }).browser, announced, [], { inATerminal: true }));

    expect(announced).toEqual(['http://localhost:4242/projects/front/home']);
  });

  it('gives in a terminal an address that opens a page with the right to act, and a bare one elsewhere', async () => {
    const announced: string[] = [];

    await serveProject(front(), 'home', false, dependencies(machine({ 4242: '1.2.0' }).browser, announced, [], { inATerminal: true }));
    await serveProject(front(), 'home', false, dependencies(machine({ 4242: '1.2.0' }).browser, announced));

    expect(announced).toEqual(['http://localhost:4242/open?to=/projects/front/home#ticket-1', 'http://localhost:4242/projects/front/home']);
  });

  it.skipIf(process.platform === 'win32')('opens the browser without the ticket in its command line, which every account of the machine can read', async () => {
    const opened: string[] = [];
    const { browser } = machine({ 4242: '1.2.0' });

    await serveProject(front(), 'home', true, dependencies({ ...browser, open: (target: string) => void opened.push(target) }, []));

    expect(opened).toEqual([path.join(project, 'opening-4242-projects-front-home.html')]);
    expect(fs.statSync(opened[0]!).mode & 0o777).toBe(0o600);
  });

  it('starts the server in the background when none runs, past a port another program holds', async () => {
    const { browser, events } = machine({}, { taken: [4242] });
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
