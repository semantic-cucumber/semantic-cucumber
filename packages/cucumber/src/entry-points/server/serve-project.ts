import type { Locale, MessageKey, Translate } from '../../i18n';
import { registeredLaunchOf, type KnownProject } from '../../workspace/registry/applications/project-choices';
import type { Browser, ServeOptions } from './serve';
import type { ReportSettings } from '../../report/pages/run-report/document/render-report';
import { delegatedRunner } from './runs/delegated-run';
import { PORTS_LOOKED_AT } from './hub-client';
import { ProjectHub, type RegistryWrites } from './project-hub';
import { compatibleVersions, newerVersion } from './versions';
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
  const address = (base: string, id: string): string => `${base}projects/${encodeURIComponent(id)}/${page === 'report' ? '' : page}`;
  const reveal = async (url: string, how: 'served' | 'confided' | 'started', at: number, id: string): Promise<void> => {
    dependencies.announce(url, how);
    // A tab showing this project already follows the server, and reloads by itself: no second one.
    const shown = how !== 'served' && browser.showing !== undefined && (await browser.showing(at, id, how === 'started' ? TABS_FIND_A_NEW_SERVER_MS : 0));
    if (open && !shown) browser.open(url);
  };
  const { translate, version } = dependencies;
  const { confide, locate, start, stop, free } = browser;
  if (confide !== undefined && locate !== undefined && start !== undefined && stop !== undefined && free !== undefined) {
    const servers = await Promise.all(Array.from({ length: PORTS_LOOKED_AT }, (_, step) => port + step).map(async (at) => ({ at, identity: await locate(at) })));
    const compatible = servers.find(({ identity }) => identity !== undefined && compatibleVersions(identity.version, version));
    if (compatible?.identity !== undefined) {
      if (newerVersion(version, compatible.identity.version)) {
        // The most recent version serves everyone: it reads what an older one writes, not the other way round.
        const launches = (await stop(compatible.at)) ?? [];
        await start(compatible.at, dependencies.logFile);
        for (const former of registeredLaunches(launches, launch, dependencies.registered())) await confide(compatible.at, former);
        dependencies.note(translate('cli.serverTakenOver', { former: compatible.identity.version, version }));
      }
      const id = await confide(compatible.at, launch);
      await reveal(address(`http://localhost:${compatible.at}/`, id), 'confided', compatible.at, id);
      return;
    }
    const other = servers.find(({ identity }) => identity !== undefined)?.identity;
    let at = port;
    while (!(await free(at))) at += 1;
    if (other !== undefined) dependencies.note(translate('cli.serverIncompatible', { other: other.version, version, port: String(at) }));
    await start(at, dependencies.logFile);
    dependencies.note(translate('cli.serverStarted', { port: String(at) }));
    const id = await confide(at, launch);
    await reveal(address(`http://localhost:${at}/`, id), 'started', at, id);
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
    (base) => void reveal(address(base, id), 'served', port, id),
    {
      runs: (prefix) => hub.runs(prefix),
      data: (route) => hub.data(route),
      control: (route, method) => hub.control(route, method),
      ...(dependencies.writeSetting !== undefined ? { settings: dependencies.writeSetting } : {}),
      listening: { port, onPortTaken: dependencies.onPortTaken },
    },
  );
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
    if (identity !== undefined && compatibleVersions(identity.version, version)) {
      await browser.confide(at, launch);
      return;
    }
  }
}
