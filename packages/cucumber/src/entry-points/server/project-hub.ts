import { projectAtAnotherAddress } from '../../workspace/registry/identity/copied-identity';
import { CONTROL_ROUTE } from './access/control-route';
import type { Right } from './access/server-access';
import fs from 'node:fs';
import { CATALOGS, createTranslator, type Locale, type MessageKey, type Translate } from '../../i18n';
import { arrangementChanges, writeArrangement } from '../../workspace/registry/applications/application-arrangement';
import { DeclarationRefused } from '../../workspace/registry/declaration-writing';
import { applicationMembersOf, namedApartFrom, foldersSetAside } from '../../workspace/registry/applications/application-members';
import { choiceAt, choicesAmong, registeredLaunchOf, type KnownProject, type ProjectChoice } from '../../workspace/registry/applications/project-choices';
import { RunChannel, writtenSince, type Runner } from './runs/run-channel';
import { jsonAnswer, withFields, type BodyFields, type ControlAnswer } from './control-answer';
import type { ReportSettings } from '../../report/pages/run-report/document/render-report';
import { renderServerHome } from '../../report/pages/server-home/server-home-page';
import { renderApplicationHome } from '../../report/pages/application/home/application-home-page';
import { renderCiGuidePage } from '../../report/pages/ci-guide/ci-guide-page';
import { projectAddresses, renderProjectHome } from '../../report/pages/project/project-home-page';
import { projectHref } from '../../report/pages/shared/page-addresses';
import { groupingHintOf, serviceExchangesOf, type GroupingHint } from '../../model/judgements/application/application-exchanges';
import { hintedProjectsOf } from './runs/hinted-projects';
import { declaredRoutesOf } from '../../model/facts/project/route-inventory';
import type { RegisteredProject } from '../../workspace/registry/project-registry';
import { isLaunch, type ProjectLaunch } from '../../workspace/registry/project-launch';
import { resolveIntegrationBase } from '../../configuration/project/integration-base';
import { ProjectSite, projectViewOf, type ProjectView } from './project-site';
import type { HistoryDirectory } from '../../workspace/history/history-directory';
import { type ProjectStore } from '../../workspace/history/project-store';
import { projectIdOf, shownNameOf, storedProjectPath } from '../../workspace/registry/identity/project-identity';
import { registeredRunFile } from '../../workspace/history/store-seeding';
import { pointChanges, projectHistoryView, type HistoryPoint, type ProjectHistoryView } from '../../workspace/history/trends/project-history-view';
import { toldChanges, type ToldChange } from '../../report/pages/shared/hub/what-changed-text';
import { rankedByConcern, serverMovesOf, type ProjectState, type ServerMoves } from '../../workspace/history/trends/project-moves';
import { applicationPanelOf } from '../../workspace/history/trends/application-panel';
import { applicationTrendsOf } from '../../workspace/history/trends/application-trends';
import { ApplicationBoxSite, type FrozenService } from './application-box-site';
import { HubControl } from './hub-control';
import type { HubDescriptor } from '../../workspace/sharing/hub-descriptor';
import type { HubOwner } from '../../workspace/sharing/hub-state';
import type { HubPanel } from '../../report/pages/shared/hub/hub-offer';
import { gitWithoutPrompt, type Git } from '../../workspace/sharing/git-runner';
import { homeTrendsOf } from '../../workspace/history/trends/home-trends';
import { lastRunIn, readFrozenModel, type FrozenFiles } from '../../model/judgements/project/project-glance';
import { SERVED_APART_CACHE, servedApartAt } from '../../report/shell/served/served-apart';
import { referenceDateOf, RunRepository, type RunAddress, type ShownRuns } from '../../workspace/history/run-repository';
import { chosenReportOf, referenceReportOf } from '../../report/pages/run-report/document/reference-report';
import { reportFrameOf } from '../../report/pages/shared/frame/report-frame';
import { messagePage, noBranchRunPage } from './message-page';
import { branchRunGlimpsesOf } from '../../workspace/history/branches/branch-run-glimpses';
import type { ReportModel } from '../../model/judgements/project/model';
import { gitRunner } from '../../workspace/history/git-run';
import { BackfillJob, type BackfillCommand } from './runs/backfill-job';

/** What the server says of itself to a command that looks for it. */
export interface ServerIdentity {
  readonly product: 'semantic-cucumber';
  readonly version: string;
  readonly pid: number;
  readonly projects: readonly string[];
}

export interface HubSurroundings {
  readonly version: string;
  /** The projects of the registry: the confided ones are added to them. */
  readonly registered: () => readonly KnownProject[];
  readonly settings: () => ReportSettings;
  readonly translate: Translate<MessageKey>;
  /** The language of the server's own pages: the user's. */
  readonly locale: () => Locale;
  /** How a confided project's run button runs it: its own command, in its folder. */
  readonly runnerOf: (launch: ProjectLaunch) => Runner;
  /** The machine's store: the histories each home reads, the projects known without a clone; none where nothing may be read from the user's folder. */
  readonly store?: ProjectStore;
  /** How a project's past is rebuilt from its page: its own command, unless a test stands in for it. */
  readonly backfillCommand?: BackfillCommand;
  /** How the server reaches the repositories results are shared in: git without a prompt, unless a test stands in for it. */
  readonly hubGit?: Git;
  /** Writes the pages of a repository of results in its clone; none, publishing sends the data alone. */
  readonly hubSite?: (clone: string, descriptor: HubDescriptor) => void;
  /** The build of the library serving: the pages it would publish differ from another build's. */
  readonly build?: string;
  /** Takes projects out of the registry and puts them back; none where the server may not write it. */
  readonly registry?: RegistryWrites;
}

/** What the server keeps in the registry: a project forgotten from the rail, put back if undone; a grouping refused. */
export interface RegistryWrites {
  /** A later version of the library wrote the registry: nothing is written there. */
  readonly isNewer: () => boolean;
  readonly forget: (projectPath: string) => RegisteredProject | undefined;
  readonly remember: (project: RegisteredProject) => void;
  readonly refuseGrouping: (projectPaths: readonly string[]) => void;
  readonly refusedGroupings: () => readonly (readonly string[])[];
}

/**
 * The one server of every project: each confided project has its pages under `/projects/<id>/`, live; a
 * project of the registry that was not confided is served by the last report it wrote.
 */
export class ProjectHub {
  private readonly sites = new Map<string, ProjectSite>();
  private readonly channels = new Map<string, RunChannel>();
  /** When a tab showing each project last said so. */
  private readonly tabs = new Map<string, number>();
  /** The projects forgotten from the rail, by their id, to put back if the reader undoes it. */
  private readonly forgotten = new Map<string, RegisteredProject>();
  private runsOfThisPage: Map<string, ShownRuns> | undefined;
  private readonly backfills = new Map<string, BackfillJob>();
  private readonly hubs: HubControl;

  constructor(
    private readonly surroundings: HubSurroundings,
    private readonly now: () => number = Date.now,
  ) {
    this.hubs = new HubControl({
      choices: () => choicesAmong(this.known(), undefined),
      store: () => this.surroundings.store,
      git: this.surroundings.hubGit ?? gitWithoutPrompt,
      translate: this.surroundings.translate,
      now: () => new Date(this.now()),
      build: this.surroundings.build ?? this.surroundings.version,
      ...(this.surroundings.hubSite !== undefined ? { site: this.surroundings.hubSite } : {}),
    });
  }

  /** Takes a project in, or takes its launch again; answers its id. */
  confide(confided: ProjectLaunch): string {
    // A launch an older version kept names the project folder, where a classic suite may sit beside the semantic one.
    const launch = { ...confided, root: resolveIntegrationBase(confided.root) };
    this.sites.set(launch.path, new ProjectSite(launch, () => this.idOf(launch.path), {
      choices: () => this.choices(launch.path),
      groupingHint: () => this.groupingHint(this.choices(launch.path), launch.path),
      hub: () => this.loneHubPanel(launch.path),
      settings: this.surroundings.settings,
      sequenceDeclarationAddress: () => `${CONTROL_ROUTE}/sequence-trace/${encodeURIComponent(this.idOf(launch.path))}`,
      domainTagsAddress: () => `${CONTROL_ROUTE}/domain-tags/${encodeURIComponent(this.idOf(launch.path))}`,
      runLogAddress: () => `${CONTROL_ROUTE}/run-log/${encodeURIComponent(this.idOf(launch.path))}/`,
      isRunning: () => this.channels.get(launch.path)?.isRunning === true,
      history: () => this.historyOf(launch),
      runs: () => this.repositoryOf({ name: launch.name, path: launch.path, launch }),
      historyChangesAddress: () => `${CONTROL_ROUTE}/history-changes/${encodeURIComponent(this.idOf(launch.path))}`,
      ...(this.history !== undefined ? { backfillAddress: () => `${CONTROL_ROUTE}/history-backfill/${encodeURIComponent(this.idOf(launch.path))}` } : {}),
    }));
    // Confided again — by the run its own page started, say — it keeps its run button: replacing it mid-run
    // would cut the page from the end of its run.
    if (!this.channels.has(launch.path)) this.channels.set(launch.path, new RunChannel(this.surroundings.runnerOf(launch), writtenSince(launch.runFile)));
    return this.idOf(launch.path);
  }

  /** What a server taking over must confide again: every project, as it was launched. */
  launches(): ProjectLaunch[] {
    return [...this.sites.values()].map(({ launch }) => launch);
  }

  /** Whether a project's tests are running: the server stays up for them, whatever the time. */
  isRunning(): boolean {
    return [...this.channels.values()].some((channel) => channel.isRunning);
  }

  identity(): ServerIdentity {
    return { product: 'semantic-cucumber', version: this.surroundings.version, pid: process.pid, projects: [...this.sites.keys()] };
  }

  /** The page at `route`; the server's home page for any address it does not know. */
  render(route: string): string {
    // A page reads each project's runs many times over: once per page, never across pages.
    this.runsOfThisPage = new Map();
    try {
      return this.page(route);
    } finally {
      this.runsOfThisPage = undefined;
    }
  }

  private page(route: string): string {
    const application = /^\/applications\/([^/]+)\/?$/.exec(route);
    if (application !== null) return this.applicationPage(decodeURIComponent(application[1] ?? ''));
    const guidePage = /^\/(applications|projects)\/([^/]+)\/ci$/.exec(route);
    if (guidePage !== null) return this.ciGuidePage(guidePage[1] === 'applications' ? 'application' : 'project', decodeURIComponent(guidePage[2] ?? ''));
    const boxPage = /^\/applications\/([^/]+)\/(box|service\/\d+|model\/\d+)$/.exec(route);
    if (boxPage !== null) {
      const name = decodeURIComponent(boxPage[1] ?? '');
      return this.applicationBox(name)?.render(boxPage[2] ?? '') ?? messagePage(this.surroundings.translate('application.unknown', { name }));
    }
    const target = this.target(route);
    if (target === undefined) {
      const choices = this.choices(undefined);
      return renderServerHome(choices, this.surroundings.locale(), this.movesOf(choices), new Date(this.now()), this.groupingHint(choices));
    }
    if ('missing' in target) return messagePage(this.surroundings.translate('projects.unknown', { target: target.missing }));
    const site = this.siteOf(target.choice.path);
    if (site !== undefined) return site.page(target.view, target.chosen);
    const known = this.known().find((project) => project.path === target.choice.path);
    if (known?.stored === true && target.view === 'home') return this.storedHome(known, target.choice);
    if (known !== undefined) {
      const locale = this.surroundings.locale();
      const choices = this.choices(target.choice.path);
      const options = { locale, projects: choices, ...reportFrameOf(choices, target.choice, locale, this.groupingHint(choices, target.choice.path)) };
      if (target.chosen !== undefined) return chosenReportOf(this.repositoryOf(known), target.chosen, options) ?? noBranchRunPage(this.surroundings.translate, target.choice.name, target.chosen);
      const page = referenceReportOf(this.repositoryOf(known), options);
      if (page !== undefined) return page;
    }
    if (target.choice.report !== undefined) return fs.readFileSync(target.choice.report, 'utf8');
    return messagePage(this.surroundings.translate('projects.noReport', { name: target.choice.name, path: target.choice.path }));
  }

  /**
   * The home of a project kept in the store with no clone here: what its last run froze and its history, to
   * read — nothing to run it with, the analysis being the report's.
   */
  private storedHome(project: KnownProject, choice: ProjectChoice): string {
    const runs = this.repositoryOf(project);
    const shown = runs.reference();
    const files = shown.complete ?? shown.partial?.files;
    const history = this.history === undefined ? undefined : projectHistoryView(this.history, project, NO_REPOSITORY, new Date(this.now()), runs);
    return renderProjectHome({
      hasRun: files !== undefined,
      branchRuns: branchRunGlimpsesOf(runs, projectAddresses(choice.id).execution),
      project: choice.name,
      projectPath: project.path,
      locale: this.surroundings.locale(),
      projects: this.choices(project.path),
      addresses: projectAddresses(choice.id),
      ...lastRunIn(files),
      ...(history !== undefined ? { history } : {}),
    });
  }

  /** The data at `route`, which a page reads rather than shows: the model of a service of an application; none for a page. */
  data(route: string): string | undefined {
    const holes = /^\/applications\/([^/]+)\/holes$/.exec(route);
    if (holes !== null) {
      const application = decodeURIComponent(holes[1] ?? '');
      const box = this.applicationBox(application);
      return box === undefined ? undefined : JSON.stringify({ application, ...box.whatNoTestPlays() });
    }
    const model = /^\/applications\/([^/]+)\/model\/(\d+)$/.exec(route);
    if (model === null) return undefined;
    return this.applicationBox(decodeURIComponent(model[1] ?? ''))?.model(Number(model[2]));
  }

  /** The pages below an application's address that its map opens: the services' reports and models. */
  boxPages(application: string): string[] {
    return this.applicationBox(application)?.pages() ?? [];
  }

  /** The run button at `/projects/<id>`. */
  runs(prefix: string): RunChannel | undefined {
    const target = this.target(`${prefix}/`);
    if (target === undefined || 'missing' in target || this.siteOf(target.choice.path) === undefined) return undefined;
    return this.channels.get(target.choice.path);
  }

  /**
   * A tab says it shows a page: answered with what tells it to reload — the server's pid, which
   * changes when another takes over, and the date of the project's last trace, which changes after a run.
   */
  presence(page: string, right?: Right): { readonly pid: number; readonly stamp: number } {
    // `/projects/<id>` without its slash names the project too.
    const target = this.target(/^\/projects\/[^/]+$/.test(page) ? `${page}/` : page);
    if (target === undefined || 'missing' in target) return { pid: process.pid, stamp: 0 };
    // A tab that can only read does not show the project to its user: a command opens it another.
    if (right !== undefined) this.tabs.set(target.choice.path, this.now());
    const launch = this.siteOf(target.choice.path)?.launch;
    return { pid: process.pid, stamp: modifiedAt(launch?.runFile ?? target.choice.report) };
  }

  /** Writes `{ domain, tag }` into the project's `domainTags`; the refusal of a file it cannot change is the answer's text. */
  private declareDomainTag(id: string, { domain, tag }: BodyFields): ControlAnswer {
    const target = this.target(`/projects/${encodeURIComponent(id)}/`);
    const site = target === undefined || 'missing' in target ? undefined : this.siteOf(target.choice.path);
    if (site === undefined) return { status: 404, body: `No project ${id} on this server.` };
    if (typeof domain !== 'string' || domain === '' || typeof tag !== 'string' || tag === '') return { status: 400, body: 'a domain and a tag expected' };
    try {
      return jsonAnswer(site.declareDomainTag(domain, tag));
    } catch (error) {
      return { status: 400, body: error instanceof Error ? error.message : String(error) };
    }
  }

  /** Writes the project's `sequenceTrace` declaration; the refusal of a file it cannot read is the answer's text. */
  private declareSequenceTrace(id: string): ControlAnswer {
    const target = this.target(`/projects/${encodeURIComponent(id)}/`);
    const site = target === undefined || 'missing' in target ? undefined : this.siteOf(target.choice.path);
    if (site === undefined) return { status: 404, body: `No project ${id} on this server.` };
    try {
      return jsonAnswer({ file: site.declareSequenceTrace() });
    } catch (error) {
      return { status: 400, body: error instanceof Error ? error.message : String(error) };
    }
  }

  /** A log of the environment of the project `id`, as text; a 404 for any other file, or a project not confided. */
  private runLog(id: string, name: string): ControlAnswer {
    const target = this.target(`/projects/${encodeURIComponent(id)}/`);
    const site = target === undefined || 'missing' in target ? undefined : this.siteOf(target.choice.path);
    const content = site?.runLog(name);
    return content === undefined ? { status: 404, body: `No log ${name} for ${id}.` } : { status: 200, body: content };
  }

  /** Whether a tab shows the project `id`: it said so within the last beats. */
  showing(id: string): boolean {
    const target = this.target(`/projects/${encodeURIComponent(id)}/`);
    if (target === undefined || 'missing' in target) return false;
    return this.now() - (this.tabs.get(target.choice.path) ?? -Infinity) <= TAB_SEEN_MS;
  }

  /** The commands' side of the server: who it is, and taking a project in. */
  control(route: string, method: string, right?: Right): ((body: string) => ControlAnswer) | undefined {
    if (route === CONTROL_ROUTE && method === 'GET') return () => jsonAnswer(right === 'command' ? this.identity() : { ...this.identity(), projects: [] });
    if (route === `${CONTROL_ROUTE}/settings` && method === 'GET') return () => jsonAnswer(this.surroundings.settings());
    const apart = method === 'GET' ? servedApartAt(route) : undefined;
    if (apart !== undefined) return () => ({ status: 200, body: apart.body, contentType: apart.contentType, cacheControl: SERVED_APART_CACHE });
    if (route === `${CONTROL_ROUTE}/presence` && method === 'POST') {
      return withFields(({ path: page }) => jsonAnswer(this.presence(typeof page === 'string' ? page : '/', right)));
    }
    const declaration = new RegExp(`^${CONTROL_ROUTE}/sequence-trace/([^/]+)$`).exec(route);
    if (declaration !== null && method === 'POST') return () => this.declareSequenceTrace(decodeURIComponent(declaration[1] ?? ''));
    const domainTag = new RegExp(`^${CONTROL_ROUTE}/domain-tags/([^/]+)$`).exec(route);
    if (domainTag !== null && method === 'POST') return withFields((fields) => this.declareDomainTag(decodeURIComponent(domainTag[1] ?? ''), fields));
    const log = new RegExp(`^${CONTROL_ROUTE}/run-log/([^/]+)/([^/]+)$`).exec(route);
    if (log !== null && method === 'GET') return () => this.runLog(decodeURIComponent(log[1] ?? ''), decodeURIComponent(log[2] ?? ''));
    const backfill = new RegExp(`^${CONTROL_ROUTE}/history-backfill/([^/]+)$`).exec(route);
    if (backfill !== null && (method === 'POST' || method === 'GET')) return () => this.backfill(decodeURIComponent(backfill[1] ?? ''), method === 'POST');
    const changes = new RegExp(`^${CONTROL_ROUTE}/history-changes/([^/]+)$`).exec(route);
    if (changes !== null && method === 'POST') return withFields((fields) => jsonAnswer(this.historyChanges(decodeURIComponent(changes[1] ?? ''), fields)));
    const asked = new RegExp(`^${CONTROL_ROUTE}/tabs/([^/]+)$`).exec(route);
    if (asked !== null && method === 'GET') return () => jsonAnswer({ showing: this.showing(decodeURIComponent(asked[1] ?? '')) });
    if (route === `${CONTROL_ROUTE}/applications` && method === 'POST') return withFields((fields) => this.arrange(fields));
    if (route === `${CONTROL_ROUTE}/applications/refused` && method === 'POST') return withFields((fields) => this.registryRefusal() ?? this.refuseGrouping(fields));
    if (route === `${CONTROL_ROUTE}/hub` && method === 'POST') return withFields((fields) => this.hubs.associate(fields));
    if (route === `${CONTROL_ROUTE}/hub/publish` && method === 'POST') return withFields((fields) => this.hubs.publish(fields));
    if (route === `${CONTROL_ROUTE}/hub/fetch` && method === 'POST') return withFields((fields) => this.hubs.fetch(fields));
    if (route === `${CONTROL_ROUTE}/hub/news` && method === 'POST') return withFields((fields) => this.hubs.news(fields));
    if (route === `${CONTROL_ROUTE}/hub/guide` && method === 'POST') return withFields((fields) => this.hubs.guide(fields));
    if (route === `${CONTROL_ROUTE}/hub/wire` && method === 'POST') return withFields((fields) => this.hubs.wire(fields));
    if (route === `${CONTROL_ROUTE}/hub/diagnose` && method === 'POST') return withFields((fields) => this.hubs.diagnose(fields));
    if (route === `${CONTROL_ROUTE}/projects/forget` && method === 'POST') return withFields((fields) => this.registryRefusal() ?? this.forget(idIn(fields)));
    if (route === `${CONTROL_ROUTE}/projects/remember` && method === 'POST') return withFields((fields) => this.registryRefusal() ?? this.remember(idIn(fields)));
    if (route === `${CONTROL_ROUTE}/projects` && method === 'POST') {
      return withFields((fields) => {
        if (!isLaunch(fields)) return { status: 400, body: 'not a launch' };
        try {
          return jsonAnswer({ id: this.confide(fields) });
        } catch (error) {
          return { status: 400, body: error instanceof Error ? error.message : String(error) };
        }
      });
    }
    return undefined;
  }

  /**
   * The site of a project: confided, or taken back from the launch the registry kept — a server restarted, or
   * stopped for idleness, has lost its projects, and their pages would fall back to a report written long ago.
   */
  private siteOf(projectPath: string): ProjectSite | undefined {
    if (!this.sites.has(projectPath)) {
      const launch = registeredLaunchOf(this.surroundings.registered(), projectPath);
      if (launch !== undefined) this.confide(launch);
    }
    return this.sites.get(projectPath);
  }

  private get history(): HistoryDirectory | undefined {
    return this.surroundings.store?.history;
  }

  /**
   * The projects the store knows that this machine has no clone of, registered or confided: shown from the last run
   * kept, to read — nothing to run them with.
   */
  private storedOnly(cloned: readonly KnownProject[]): KnownProject[] {
    const store = this.surroundings.store;
    if (store === undefined) return [];
    const clonedIds = new Set(cloned.filter((project) => projectAtAnotherAddress(store, project) === undefined).map((project) => projectIdOf(project)));
    return store.projects().flatMap((project) => {
      if (clonedIds.has(project.id)) return [];
      const latest = RunRepository.stored(project, store).kept();
      if (latest?.at === undefined) return [];
      return [{ path: storedProjectPath(project.id), name: project.name, stored: true, lastRun: latest.at.toISOString(), ...(project.application !== undefined ? { application: project.application } : {}), ...(project.defaultStack !== undefined ? { defaultStack: project.defaultStack } : {}) }];
    });
  }

  /** The files of a project's run of reference: its last complete one, else a partial one. */
  private frozenFilesOf(project: KnownProject | undefined): FrozenFiles | undefined {
    const runs = project === undefined ? undefined : this.shownRunsOf(project);
    return runs?.complete ?? runs?.partial?.files;
  }

  private shownRunsOf(project: KnownProject): ShownRuns {
    const read = (): ShownRuns => this.repositoryOf(project).reference();
    const page = this.runsOfThisPage;
    if (page === undefined) return read();
    const shown = page.get(project.path) ?? read();
    page.set(project.path, shown);
    return shown;
  }

  /**
   * A project's runs: its clone's last ones, the store's — a colleague's too, fetched. The one way the server
   * reaches them, so that every page reads the same run, branch and stack.
   */
  private repositoryOf(project: KnownProject): RunRepository {
    return RunRepository.ofClone(project, project.stored === true ? undefined : registeredRunFile(project), this.surroundings.store);
  }

  /** Every project the server knows, the confided ones first if the registry does not list them. */
  private known(): KnownProject[] {
    // A project the server can take back is as live as a confided one: its home page and run button work.
    const registered = this.surroundings.registered().map((project) => this.withReferenceDate(this.sites.has(project.path) || project.launch !== undefined ? { ...project, live: true } : project));
    const confided = [...this.sites.values()]
      .map(({ launch }) => launch)
      .filter((launch) => !registered.some((project) => project.path === launch.path))
      .map((launch) => this.withReferenceDate({ path: launch.path, name: launch.name, live: true, launch }));
    return [...confided, ...registered, ...this.storedOnly([...confided, ...registered])];
  }

  /** A project dated by its run of reference, not by the last run the registry saw, which may have played part of the suite; by that one when no run of it can be read. */
  private withReferenceDate(project: KnownProject): KnownProject {
    const at = referenceDateOf(this.shownRunsOf(project));
    return at === undefined ? project : { ...project, lastRun: at.toISOString() };
  }

  private choices(currentPath: string | undefined): ProjectChoice[] {
    return choicesAmong(this.known(), currentPath).map((choice) => (this.channels.get(choice.path)?.isRunning === true ? { ...choice, running: true } : choice));
  }

  /** What moves among the projects, for the server's home: their last runs, and their histories when kept. */
  private movesOf(choices: readonly ProjectChoice[]): ServerMoves<ProjectChoice> {
    return serverMovesOf(this.statesOf(choices), new Date(this.now()));
  }

  /** An application's home: its services, the most worrying first, each with its run and its curve. */
  private applicationPage(application: string): string {
    const known = this.known();
    const choices = choicesAmong(known, undefined);
    const { members, copies } = applicationMembersOf(choices, application);
    if (members.length === 0) return messagePage(this.surroundings.translate('application.unknown', { name: application }));
    const now = new Date(this.now());
    const states = this.statesOf(members);
    const services = rankedByConcern(states, now).map(({ project, move }) => {
      const state = states.find((candidate) => candidate.project === project);
      const trend = homeTrendsOf(state?.line ?? [], now)?.gauges.quality?.values;
      const read = this.branchReadOf(known.find((candidate) => candidate.path === project.path));
      return { project, ...(state?.glance !== undefined ? { glance: state.glance } : {}), ...(state?.unread !== undefined ? { unread: state.unread } : {}), ...(move !== undefined ? { move } : {}), ...(trend !== undefined ? { trend } : {}), ...foldersSetAside(copies, project.path), ...read };
    });
    const lines = states.map((state) => ({ name: state.project.name, points: state.line, ...(state.glance !== undefined ? { lastRun: state.glance } : {}) }));
    const trends = applicationTrendsOf(lines, now);
    const history = applicationPanelOf(application, lines);
    const hint = this.groupingHint(choices);
    const map = this.applicationBox(application)?.view();
    const hub = this.hubPanelOf({ kind: 'application', name: application }, application);
    return renderApplicationHome(application, choices, services, this.surroundings.locale(), now, {
      ...(map !== undefined ? { map } : {}),
      ...(hint !== undefined ? { hint } : {}),
      ...(trends !== undefined ? { trends } : {}),
      ...(hub !== undefined ? { hub } : {}),
      ...(history !== undefined ? { history } : {}),
    });
  }

  /** The guide to feed the repository from the CI, for an application or a project of none. */
  private ciGuidePage(kind: 'application' | 'project', key: string): string {
    const choices = choicesAmong(this.known(), undefined);
    const project = kind === 'project' ? choices.find((choice) => choice.id === key) : undefined;
    const hub = kind === 'application' ? this.hubPanelOf({ kind: 'application', name: key }, key) : project === undefined ? undefined : this.loneHubPanel(project.path);
    if (hub === undefined) return messagePage(this.surroundings.translate('hub.unknown'));
    if (hub.view.url === undefined) return messagePage(this.surroundings.translate('hub.none'));
    const guide = this.hubs.guideOf(hub.owner);
    const hint = this.groupingHint(choices);
    return renderCiGuidePage(
      {
        hub,
        ...(guide !== undefined ? { guide } : {}),
        projects: project === undefined ? choices : choicesAmong(this.known(), project.path),
        back: project === undefined ? `/applications/${encodeURIComponent(key)}/` : (projectHref(project) ?? '/'),
        ...(kind === 'application' ? { currentApplication: key } : {}),
        ...(hint !== undefined ? { hint } : {}),
      },
      this.surroundings.locale(),
      new Date(this.now()),
    );
  }

  /** A project of no application has its own repository; one of an application shares its application's. */
  private loneHubPanel(projectPath: string): HubPanel | undefined {
    const choices = choicesAmong(this.known(), undefined);
    const project = choices.find((choice) => choice.path === projectPath);
    if (project === undefined || project.application !== undefined) return undefined;
    const applications = [...new Set(choices.flatMap((choice) => (choice.application === undefined ? [] : [choice.application])))];
    return this.hubPanelOf({ kind: 'project', id: project.id }, project.name, applications);
  }

  /** What the page of an application, or of a project of none, says of its repository; none where nothing is kept to publish. */
  private hubPanelOf(owner: HubOwner, name: string, applications?: readonly string[]): HubPanel | undefined {
    if (this.surroundings.store === undefined) return undefined;
    const view = this.hubs.viewOf(owner);
    return view === undefined ? undefined : { owner, name, view, ...(applications !== undefined ? { applications } : {}) };
  }

  /** The Box view of an application, over the models its services' last runs froze; none for an unknown one. */
  private applicationBox(application: string): ApplicationBoxSite | undefined {
    const known = this.known();
    const choices = choicesAmong(known, undefined);
    const { members } = applicationMembersOf(choices, application);
    if (members.length === 0) return undefined;
    const frozen = (project: ProjectChoice): FrozenService => {
      const found = known.find((candidate) => candidate.path === project.path);
      const runs = found === undefined ? undefined : this.shownRunsOf(found);
      const files = runs?.complete ?? runs?.partial?.files;
      const model = files === undefined ? undefined : readFrozenModel(files);
      if (model === undefined) return { project, ...lastRunIn(files) };
      const read = this.branchReadOf(found);
      const declaredRoutes = project.stored === true || servesItsRoutes(model) ? undefined : declaredRoutesOf(project.path);
      const partial = runs?.complete === undefined ? runs?.partial?.played : undefined;
      return { project, model: model as ReportModel, ...(declaredRoutes === undefined ? {} : { declaredRoutes }), ...(partial === undefined ? {} : { partial }), ...read };
    };
    const outside = namedApartFrom(members, choices.filter((choice) => choice.application !== application));
    return new ApplicationBoxSite(members.map(frozen), this.surroundings.locale(), outside.map(frozen));
  }

  private groupingHint(choices: readonly ProjectChoice[], involving?: string): GroupingHint | undefined {
    const known = this.known();
    const exchangesOf = (choice: ProjectChoice) => {
      const files = this.frozenFilesOf(known.find((project) => project.path === choice.path));
      return files === undefined ? {} : serviceExchangesOf(choice.name, readFrozenModel(files));
    };
    return groupingHintOf(hintedProjectsOf(choices, exchangesOf), { ...(involving !== undefined ? { involving } : {}), refused: this.surroundings.registry?.refusedGroupings() ?? [] });
  }

  /** The branch a project's run of reference was played on, as its curve draws it; none before a complete run. */
  private branchReadOf(project: KnownProject | undefined): { readonly branch?: string } {
    const branch = project === undefined || this.shownRunsOf(project).complete === undefined ? undefined : this.repositoryOf(project).shown().track;
    return branch === undefined ? {} : { branch };
  }

  /** Each project's last run, and its history when kept. */
  private statesOf(choices: readonly ProjectChoice[]): ProjectState<ProjectChoice>[] {
    const known = this.known();
    return choices.map((choice) => {
      const project = known.find((candidate) => candidate.path === choice.path);
      return { project: choice, ...lastRunIn(this.frozenFilesOf(project)), line: project === undefined ? [] : this.repositoryOf(project).curve() };
    });
  }

  private registryRefusal(): ControlAnswer | undefined {
    return this.surroundings.registry?.isNewer() === true ? { status: 409, body: this.surroundings.translate('projects.registryNotRead') } : undefined;
  }

  /** Takes a project out of the registry, its folder untouched; the server stops serving it until a command confides it again. */
  private forget(id: string): ControlAnswer {
    const registry = this.surroundings.registry;
    const choice = choicesAmong(this.known(), undefined).find((candidate) => candidate.id === id);
    if (registry === undefined || choice === undefined) return { status: 404, body: 'no such project' };
    const entry = registry.forget(choice.path);
    this.sites.delete(choice.path);
    if (entry !== undefined) this.forgotten.set(id, entry);
    return jsonAnswer({ forgotten: choice.name });
  }

  private remember(id: string): ControlAnswer {
    const entry = this.forgotten.get(id);
    if (this.surroundings.registry === undefined || entry === undefined) return { status: 404, body: 'nothing forgotten under this id' };
    this.surroundings.registry.remember(entry);
    this.forgotten.delete(id);
    return jsonAnswer({ remembered: shownNameOf(entry) });
  }

  /** « They are distinct applications »: the projects of the hint, by their ids, kept as no grouping to offer. */
  private refuseGrouping({ members }: BodyFields): ControlAnswer {
    const registry = this.surroundings.registry;
    if (registry === undefined) return { status: 404, body: 'no registry to keep the answer in' };
    const ids = new Set(Array.isArray(members) ? members.filter((member): member is string => typeof member === 'string') : []);
    const paths = choicesAmong(this.known(), undefined).filter((choice) => ids.has(choice.id)).map((choice) => choice.path);
    if (paths.length === 0) return { status: 400, body: 'the projects of the grouping expected' };
    registry.refuseGrouping(paths);
    return jsonAnswer({ refused: paths.length });
  }

  private arrange({ application, members }: BodyFields): ControlAnswer {
    const name = typeof application === 'string' ? application.trim() : '';
    if (name === '' || !Array.isArray(members)) return { status: 400, body: 'an application name and its members expected' };
    const changes = arrangementChanges(choicesAmong(this.known(), undefined), name, new Set(members.filter((member): member is string => typeof member === 'string')));
    try {
      const written = writeArrangement(changes).filter(({ outcome }) => outcome !== 'unchanged').map(({ project, file, outcome, from, to }) => ({ project: project.name, file, outcome, ...(from !== undefined ? { from } : {}), ...(to !== undefined ? { to } : {}) }));
      return jsonAnswer({ written });
    } catch (error) {
      if (error instanceof DeclarationRefused) return { status: 409, body: JSON.stringify({ project: error.project.name, reason: error.reason }), contentType: 'application/json; charset=utf-8' };
      throw error;
    }
  }

  /** Starts the rebuilding of a project's past (POST), or tells where it stands (GET). */
  private backfill(id: string, start: boolean): ControlAnswer {
    const target = this.target(`/projects/${encodeURIComponent(id)}/`);
    const site = target === undefined || 'missing' in target ? undefined : this.siteOf(target.choice.path);
    if (site === undefined || this.history === undefined) return { status: 404, body: 'no such project' };
    let job = this.backfills.get(site.launch.path);
    if (job === undefined) {
      job = new BackfillJob(site.launch, this.surroundings.backfillCommand);
      this.backfills.set(site.launch.path, job);
    }
    if (start && !job.start()) return { status: 409, body: 'already rebuilding' };
    return jsonAnswer(job.status());
  }

  /** What changed between two points of a project's track, in sentences of its language. */
  private historyChanges(id: string, { from, to }: BodyFields): ToldChange[] {
    const history = this.history;
    const target = this.target(`/projects/${encodeURIComponent(id)}/`);
    if (history === undefined || target === undefined || 'missing' in target) return [];
    if (!isHistoryPoint(from) || !isHistoryPoint(to)) return [];
    const project = target.choice;
    const locale = this.siteOf(project.path)?.locale() ?? this.surroundings.locale();
    const known = this.known().find((candidate) => candidate.path === project.path) ?? project;
    const changes = pointChanges(history, project, this.repositoryOf(known), from, to);
    return toldChanges(changes, createTranslator(CATALOGS[locale], locale));
  }

  private historyOf(launch: ProjectLaunch): ProjectHistoryView | undefined {
    const history = this.history;
    return history === undefined ? undefined : projectHistoryView(history, launch, gitRunner(launch.path), new Date(this.now()), this.repositoryOf({ name: launch.name, path: launch.path, launch }));
  }

  private idOf(path: string): string {
    return choicesAmong(this.known(), path).find((choice) => choice.path === path)?.id ?? path;
  }

  private target(route: string): { choice: ProjectChoice; view: ProjectView; chosen?: RunAddress } | { missing: string } | undefined {
    const match = /^\/projects\/([^/]+)\/(.*)$/.exec(route);
    if (match === null) return undefined;
    const id = decodeURIComponent(match[1] ?? '');
    const choice = choiceAt(id, choicesAmong(this.known(), undefined));
    if (choice === undefined) return { missing: id };
    return { choice, ...projectViewOf(match[2] ?? '') };
  }
}

/** A project known by the store alone: no repository to ask its releases. */
const NO_REPOSITORY = (): null => null;

function isHistoryPoint(value: unknown): value is HistoryPoint {
  const point = value as Partial<HistoryPoint> | null;
  return typeof point === 'object' && point !== null && typeof point.track === 'string' && typeof point.at === 'string';
}

/** A tab beats every 5 seconds while visible: seen within 7, it is there. */
const TAB_SEEN_MS = 7000;

function modifiedAt(file: string | undefined): number {
  try {
    return file === undefined ? 0 : fs.statSync(file).mtimeMs;
  } catch {
    return 0;
  }
}

/**
 * What names a project known only from the store: its id, never the folder — a repository's pages are rendered on a
 * clone in a temporary folder, whose path would show in them and change at each publication.
 */

function idIn({ id }: BodyFields): string {
  return typeof id === 'string' ? id : '';
}

/** A model whose run read the routes the project serves: the server need not read them again. */
function servesItsRoutes(model: unknown): boolean {
  const http = (model as { readonly http?: { readonly routes?: unknown } | null }).http;
  return Array.isArray(http?.routes);
}
