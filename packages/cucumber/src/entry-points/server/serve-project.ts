import type { Locale, MessageKey, Translate } from '../../i18n';
import { registeredLaunchOf, type KnownProject } from '../../workspace/registry/applications/project-choices';
import type { Browser, ServeOptions } from './serve';
import type { ReportSettings } from '../../report/pages/run-report/document/render-report';
import { delegatedRunner } from './runs/delegated-run';
import { PORTS_LOOKED_AT, type UnprovenServer } from './access/server-client';
import { ProjectHub, type RegistryWrites } from './project-hub';
import { openingAddress } from './access/access-routes';
import { openThrough } from './access/opening-file';
import { newerVersion, servesVersion } from './versions';
import type { ProjectLaunch } from '../../workspace/registry/project-launch';
import type { ProjectView } from './project-site';

export interface ServeProjectDependencies {
  readonly browser: Browser;
  readonly port: number;
  readonly version: string;
  readonly translate: Translate<MessageKey>;
  readonly locale: () => Locale;
  readonly registered: () => readonly KnownProject[];
  readonly registry?: RegistryWrites;
  readonly settings: () => ReportSettings;
  readonly writeSetting: ServeOptions['settings'];
  readonly onPortTaken: (taken: number, used: number) => void;
  /**
   * Says where the project is served — the command's last word: `served` from this process, `confided` to a
   * server already running, `started` by this command, in the background.
   */
  readonly announce: (url: string, how: 'served' | 'confided' | 'started') => void;
  /** Says what happened to the server on the way: started, taken over, or set apart. */
  readonly note: (message: string) => void;
  /** Where a detached server writes its output. */
  readonly logFile: string;
  /** The file of the user's the browser is sent to a page through. */
  readonly openingFile: (port: number, page: string) => string;
  readonly inATerminal: boolean;
}

let serving = false;

/** How long tabs left open are given to find a server just started (they look every 2 seconds). */
const TABS_FIND_A_NEW_SERVER_MS = 2500;

/** Whether this process holds the server: a command that only confided its project has nothing left to do. */
export function servesInThisProcess(): boolean {
  return serving;
}

/**
 * Serves a project on the one server: confided to the server already listening, the command is done; else
 * it starts the server, which holds the process.
 */
export async function serveProject(launch: ProjectLaunch, page: ProjectView, open: boolean, dependencies: ServeProjectDependencies): Promise<void> {
  const { browser, port } = dependencies;
  const pathOf = (id: string): string => `/projects/${encodeURIComponent(id)}/${page === 'report' ? '' : page}`;
  if (reachesDetachedServers(browser)) {
    const { at, how } = await serverFor(launch, browser, dependencies);
    const id = await browser.confide(at, launch);
    await reveal({ at, how, id, page: pathOf(id) }, open, browser, dependencies);
    return;
  }
  // A world that cannot start a detached server (tests): the server runs in this process.
  const hub = new ProjectHub({
    version: dependencies.version,
    registered: dependencies.registered,
    ...(dependencies.registry !== undefined ? { registry: dependencies.registry } : {}),
    settings: dependencies.settings,
    translate: dependencies.translate,
    locale: dependencies.locale,
    runnerOf: (confided) => delegatedRunner(confided),
  });
  const id = hub.confide(launch);
  serving = true;
  browser.serve(
    (route) => hub.render(route),
    (base) => {
      const url = `${base.slice(0, -1)}${pathOf(id)}`;
      dependencies.announce(url, 'served');
      if (open) browser.open(url);
    },
    {
      runs: (prefix) => hub.runs(prefix),
      data: (route) => hub.data(route),
      control: (route, method, right) => hub.control(route, method, right),
      ...(dependencies.writeSetting !== undefined ? { settings: dependencies.writeSetting } : {}),
      listening: { port, onPortTaken: dependencies.onPortTaken },
    },
  );
}

type DetachedServers = Browser & Required<Pick<Browser, 'locate' | 'confide' | 'start' | 'stop' | 'free' | 'ticket' | 'unproven'>>;

function reachesDetachedServers(browser: Browser): browser is DetachedServers {
  const { locate, confide, start, stop, free, ticket, unproven } = browser;
  return [locate, confide, start, stop, free, ticket, unproven].every((reach) => reach !== undefined);
}

interface ChosenServer {
  readonly at: number;
  readonly how: 'confided' | 'started';
}

/** The user's server that can serve the project, replaced when older; else one started for it. */
async function serverFor(launch: ProjectLaunch, browser: DetachedServers, dependencies: ServeProjectDependencies): Promise<ChosenServer> {
  const { port, version, translate } = dependencies;
  const servers = await Promise.all(Array.from({ length: PORTS_LOOKED_AT }, (_, step) => port + step).map(async (at) => ({ at, identity: await browser.locate(at) })));
  const compatible = servers.find(({ identity }) => identity !== undefined && servesVersion(identity, version));
  if (compatible?.identity === undefined) return startedBeside(servers.find(({ identity }) => identity !== undefined)?.identity?.version, browser, dependencies);
  const { at, identity } = compatible;
  if (!newerVersion(version, identity.version)) return { at, how: 'confided' };
  // The most recent version serves everyone: it reads what an older one writes, not the other way round.
  const launches = await browser.stop(at);
  if (launches === undefined) return startedBeside(identity.version, browser, dependencies);
  await browser.start(at, dependencies.logFile);
  for (const former of registeredLaunches(launches, launch, dependencies.registered())) await browser.confide(at, former);
  dependencies.note(translate('cli.serverTakenOver', { former: identity.version, version }));
  return { at, how: 'confided' };
}

async function startedBeside(other: string | undefined, browser: DetachedServers, dependencies: ServeProjectDependencies): Promise<ChosenServer> {
  const { version, translate } = dependencies;
  let at = dependencies.port;
  let unproven: UnprovenServer | undefined;
  while (!(await browser.free(at))) {
    unproven ??= await browser.unproven(at);
    at += 1;
  }
  if (other !== undefined) dependencies.note(translate('cli.serverIncompatible', { other, version, port: String(at) }));
  else if (unproven?.kind === 'former') dependencies.note(translate('cli.serverFormer', { other: unproven.version, port: String(at) }));
  else if (unproven?.kind === 'foreign') dependencies.note(translate('cli.serverForeign', { port: String(at) }));
  await browser.start(at, dependencies.logFile);
  dependencies.note(translate('cli.serverStarted', { port: String(at) }));
  return { at, how: 'started' };
}

/** Says the address and opens it. Each goes with a ticket of its own, which gives the page the right to act. */
async function reveal(served: ChosenServer & { readonly id: string; readonly page: string }, open: boolean, browser: DetachedServers, dependencies: ServeProjectDependencies): Promise<void> {
  const { at, how, id, page } = served;
  const base = `http://localhost:${at}/`;
  const bare = `${base.slice(0, -1)}${page}`;
  // The project is served already: without a ticket, its page still opens, to be read.
  const withATicket = async (): Promise<string> => browser.ticket(at).then((ticket) => openingAddress(base, page, ticket), () => bare);
  // Outside a terminal, the address goes to a log others may read, and nobody clicks it before the ticket is over.
  dependencies.announce(dependencies.inATerminal ? await withATicket() : bare, how);
  // A tab showing this project already follows the server, and reloads by itself: no second one.
  const shown = browser.showing !== undefined && (await browser.showing(at, id, how === 'started' ? TABS_FIND_A_NEW_SERVER_MS : 0));
  if (open && !shown) openThrough(dependencies.openingFile(at, page), await withATicket(), browser.open);
}

// Only the folders are taken from what the stopped server answers: any program listening on its port may answer with
// a launch of its own, naming the program to run.
function registeredLaunches(served: readonly ProjectLaunch[], launch: ProjectLaunch, registered: readonly KnownProject[]): ProjectLaunch[] {
  return served.flatMap((former) => {
    const kept = registeredLaunchOf(registered, former.path);
    return kept === undefined || kept.path === launch.path ? [] : [kept];
  });
}

/**
 * A run written without being served (outside a terminal) still tells the server already running, if any and
 * compatible: its tabs reload on the new trace. It never starts one.
 */
export async function confideIfServed(launch: ProjectLaunch, browser: Browser, port: number, version: string): Promise<void> {
  if (browser.locate === undefined || browser.confide === undefined) return;
  for (let at = port; at < port + PORTS_LOOKED_AT; at += 1) {
    const identity = await browser.locate(at);
    if (identity !== undefined && servesVersion(identity, version)) {
      await browser.confide(at, launch);
      return;
    }
  }
}
