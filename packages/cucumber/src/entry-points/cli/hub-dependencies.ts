import { sharedAddressOf } from '../../support/text/without-credentials';
import { originIn, projectAtAnotherAddress } from '../../workspace/registry/identity/copied-identity';
import { shareAnAddress } from '../../workspace/registry/identity/project-origin';
import { machineMeasurer } from '../../workspace/history/run-history';
import os from 'node:os';
import { openingFile } from '../../configuration/user/registry-location';
import path from 'node:path';
import { check } from '../../model/check';
import type { MessageKey, Translate } from '../../i18n';
import { loadRunConfig, userLocale } from '../../configuration/project/run-config';
import type { ReportSettings } from '../../report/pages/run-report/document/render-report';
import { httpRoutesFrom, routesSourceOf } from '../../model/facts/project/route-inventory';
import { buildReportModel } from '../../model/judgements/project/model';
import type { Browser } from '../server/serve';
import { projectName } from '../../workspace/registry/project-name';
import { projectApplication } from '../../workspace/registry/applications/project-application';
import { projectInPlace } from '../../workspace/registry/project-in-place';
import { machineStore, machineStoreIsNewer } from '../../workspace/history/run-history';
import type { AnalysedPlace } from '../../workspace/history/backfill';
import type { SnapshotModel } from '../../workspace/history/trends/project-snapshot';
import type { HistoryDependencies } from './commands/history-command';
import { gitWithoutPrompt } from '../../workspace/sharing/git-runner';
import type { CollectDependencies } from './commands/collect-command';
import type { ProjectStore } from '../../workspace/history/project-store';
import { publishToHub } from '../../workspace/sharing/publication/hub-publication';
import { rememberPublication } from '../../workspace/sharing/publication/publication-memory';
import type { HubDescriptor } from '../../workspace/sharing/hub-descriptor';
import { writeHubSite } from '../server/static-site';
import { hubTargetOf, publishedWith, refuseCopiedIdentity, refuseUnknownIdentity, type HubCandidate, type HubTarget } from '../../workspace/sharing/hub-target';
import { projectIdOf, shownNameOf, type NamedProjectFolder } from '../../workspace/registry/identity/project-identity';
import { projectHubDeclaration } from '../../workspace/registry/declared-hub';
import { gitRunner } from '../../workspace/history/git-run';
import { ProjectRegistry } from '../../workspace/registry/project-registry';
import { registryAllowed } from '../../workspace/registry/registration';
import { LIBRARY_BUILD, LIBRARY_VERSION } from '../../support/library-version';
import type { RegistryWrites } from '../server/project-hub';
import type { ServeProjectDependencies } from '../server/serve-project';
import type { ProjectsAccess } from '../../workspace/registry/user-registry';
import { describeProblem } from './commands/config-command';
import { DEFAULT_PORT, type UserSettingsFile } from '../../configuration/user/user-settings';
import type { Console } from './console';
import { integrationRootOf } from './options';
import type { HistoryOptions } from './commands/history-options';

/** What the one server needs from the command that starts it or confides a project to it. */
export function hubDependencies(
  port: number,
  browser: Browser,
  settings: UserSettingsFile,
  projects: ProjectsAccess,
  translate: Translate<MessageKey>,
  console: Console,
  announce: ServeProjectDependencies['announce'],
): ServeProjectDependencies {
  // The registry of an older library lacks which projects are fronts: read once from their models, on the first listing.
  let frontsLearnt = false;
  return {
    browser,
    port,
    version: LIBRARY_VERSION,
    translate,
    locale: () => userLocale(process.env),
    registered: () => {
      if (!registryAllowed(projects.env)) return [];
      try {
        if (!frontsLearnt) {
          frontsLearnt = true;
          new ProjectRegistry(projects.file).learnFronts();
        }
        return new ProjectRegistry(projects.file).list();
      } catch {
        return [];
      }
    },
    ...(registryAllowed(projects.env) ? { registry: registryWrites(projects) } : {}),
    settings: () => reportSettings(settings),
    writeSetting: settingsWriter(settings, translate),
    onPortTaken: (taken, used) => console.err(translate('cli.portTaken', { taken: String(taken), used: String(used) })),
    announce,
    note: (message) => console.out(message),
    logFile: serverLogFile(projects),
    openingFile: (at, page) => openingFile({ platform: process.platform, env: process.env, home: os.homedir() }, at, page),
    inATerminal: process.stdout.isTTY === true,
  };
}

/** The registry the server's rail forgets projects from and keeps the groupings refused in. */
export function registryWrites(projects: ProjectsAccess): RegistryWrites {
  const registry = new ProjectRegistry(projects.file);
  return {
    isNewer: () => registry.isNewer(),
    forget: (projectPath) => registry.forget(projectPath),
    remember: (project) => registry.remember(project),
    refuseGrouping: (projectPaths) => registry.refuseGrouping(projectPaths),
    refusedGroupings: () => registry.refusedGroupings(),
  };
}

/** Where the detached server writes its output: beside the registry, in the user's state folder. */
export function serverLogFile(projects: ProjectsAccess): string {
  return path.join(path.dirname(projects.file), 'server.log');
}

/** What the report's gear shows: where the settings are, and the port they give. */
export function reportSettings(settings: UserSettingsFile): ReportSettings {
  return { file: settings.file, port: settings.read().settings.port ?? DEFAULT_PORT };
}

/** The gear of a served report writes the user's settings through this, refusals said in their language. */
export function settingsWriter(settings: UserSettingsFile, translate: Translate<MessageKey>): (key: string, value: string | undefined) => string | undefined {
  return (key, value) => {
    const problem = settings.write(key, value);
    return problem === undefined ? undefined : describeProblem(problem, translate);
  };
}

/** What `history backfill` reads: the project here, where its analysis looks, and git. */
export function historyDependencies(options: HistoryOptions, projects: ProjectsAccess, translate: Translate<MessageKey>): HistoryDependencies {
  const { sources, routes } = options;
  const project = projectInPlace({ cwd: process.cwd(), root: sources.root, rootGiven: sources.rootGiven, reports: sources.reports });
  const git = gitRunner(project?.path ?? process.cwd());
  const repository = git(['rev-parse', '--show-toplevel'])?.trim();
  const root = path.resolve(integrationRootOf(sources));
  const place =
    project === undefined || !repository
      ? undefined
      : {
          repository,
          root,
          ...(sources.features !== undefined ? { features: path.resolve(root, sources.features) } : {}),
          ...(sources.steps !== undefined ? { steps: path.resolve(root, sources.steps) } : {}),
          httpRoutes: routesSourceOf(process.cwd(), root, routes.httpRoutes),
        };
  const analyse = (at: AnalysedPlace): SnapshotModel | undefined => {
    const result = check({ root: at.root, ...(at.features !== undefined ? { features: at.features } : {}), ...(at.steps !== undefined ? { steps: at.steps } : {}) });
    if (result.featureFiles === 0) return undefined;
    return buildReportModel(result, { http: at.httpRoutes === undefined ? undefined : httpRoutesFrom(at.httpRoutes, routes.httpExclude, loadRunConfig(process.cwd()).domainTags), project: projectName(at.root) });
  };
  const store = registryAllowed(projects.env) ? machineStore(projects) : undefined;
  const { members, ...inPlace } = hubTargetInPlace(project, projects);
  return {
    translate,
    history: store?.history,
    newer: machineStoreIsNewer(projects) ? 'store' : new ProjectRegistry(projects.file).isNewer() ? 'registry' : undefined,
    project,
    isAtAnotherAddress: store !== undefined && project !== undefined && projectAtAnotherAddress(store, project) !== undefined,
    place,
    git,
    analyse,
    measuredBy: () => machineMeasurer(projects),
    now: new Date(),
    ...(store === undefined ? {} : { hub: { ...inPlace, publish: publisherFrom(store, project, members, translate) } }),
  };
}

/** What `history collect` reaches: GitLab's variables, the folder its job runs in, git. */
export function collectDependencies(translate: Translate<MessageKey>): CollectDependencies {
  return { translate, env: process.env, cwd: process.cwd(), git: gitWithoutPrompt, site: hubSiteWriter(translate) };
}

/** The pages a repository of results gets with each publication, in the user's language. */
export function hubSiteWriter(translate: Translate<MessageKey>): (clone: string, descriptor: HubDescriptor) => void {
  return (clone, descriptor) => writeHubSite(clone, descriptor, { version: LIBRARY_VERSION, translate, locale: userLocale(process.env) });
}

/** Where the project here publishes: its application's repository with its services, or its own. */
function hubTargetInPlace(project: NamedProjectFolder | undefined, projects: ProjectsAccess): { target?: HubTarget; refusedAddress?: string; members: readonly NamedProjectFolder[] } {
  if (project === undefined) return { members: [] };
  const candidate = (projectPath: string, name: string): HubCandidate => {
    const application = projectApplication(projectPath);
    return { path: projectPath, name: shownNameOf({ path: projectPath, name }), ...(application !== undefined ? { application } : {}), ...projectHubDeclaration(projectPath) };
  };
  const peers = new ProjectRegistry(projects.file).list().map((peer) => candidate(peer.path, peer.name));
  const here = candidate(project.path, project.name);
  const target = hubTargetOf(here, peers);
  if (target !== undefined) return { target, members: publishedWith(here, peers) };
  return { members: [], ...(here.refusedAddress === undefined ? {} : { refusedAddress: here.refusedAddress }) };
}

// The address of this very folder, or one the project already has here: one mistyped would stay among its own.
function acceptItsOwnAddress(project: NamedProjectFolder, { id, address }: { readonly id: string; readonly address: string }, store: ProjectStore): void {
  const here = originIn(project.path);
  const known = store.described(id);
  if ([here, known].some((origin) => origin?.repository !== undefined && shareAnAddress({ repository: address }, origin))) store.acceptOrigin(id, here);
}

function publisherFrom(store: ProjectStore, project: NamedProjectFolder | undefined, members: readonly NamedProjectFolder[], translate: Translate<MessageKey>): NonNullable<HistoryDependencies['hub']>['publish'] {
  return (target, { pages, sameProjectAt }) => {
    refuseUnknownIdentity(members);
    const sameProject = sameProjectAt === undefined || project === undefined ? undefined : { id: projectIdOf(project), address: sharedAddressOf(sameProjectAt) ?? sameProjectAt };
    if (sameProject !== undefined) acceptItsOwnAddress(project!, sameProject, store);
    refuseCopiedIdentity(members, store);
    const site = (clone: string): void => hubSiteWriter(translate)(clone, target.descriptor);
    const published = publishToHub({ ...target, store, ...(pages === undefined ? {} : { pages }), ...(sameProject === undefined ? {} : { sameProject }), site }, gitWithoutPrompt);
    rememberPublication(store, target.url, published, LIBRARY_BUILD, new Date());
    return published;
  };
}
