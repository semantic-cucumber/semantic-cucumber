import { withoutCredentials } from '../../support/text/without-credentials';
import { NewerStore } from '../../workspace/history/store-format';
import type { MessageKey, Translate } from '../../i18n';
import { type ProjectStore } from '../../workspace/history/project-store';
import { projectAtAnotherAddress } from '../../workspace/registry/identity/copied-identity';
import { projectIdOf } from '../../workspace/registry/identity/project-identity';
import type { Git } from '../../workspace/sharing/git-runner';
import { inspectHub, occupiedBy } from '../../workspace/sharing/hub-access';
import { fetchFromHub } from '../../workspace/sharing/hub-fetch';
import { hubTakes, isUsable, type HubDescriptor } from '../../workspace/sharing/hub-descriptor';
import { publishToHub } from '../../workspace/sharing/publication/hub-publication';
import { rememberPublication } from '../../workspace/sharing/publication/publication-memory';
import { gitTextOf, HubRefused } from '../../workspace/sharing/hub-refused';
import { hubStateOf, type HubOwner, type HubView } from '../../workspace/sharing/hub-state';
import { refusalKey, refuseCopiedIdentity, refuseUnknownIdentity } from '../../workspace/sharing/hub-target';
import { remoteHead } from '../../workspace/sharing/hub-head';
import { HubLog } from '../../workspace/sharing/hub-log';
import { HubMemory } from '../../workspace/sharing/hub-memory';
import { readCasesNews } from '../../workspace/sharing/publication/hub-news';
import { toldCasesNews, type ToldCasesNews } from '../../report/pages/shared/hub/what-changed-text';
import { pendingPublication } from '../../workspace/sharing/publication/pending-publication';
import { ciGuideOf, type CiGuide } from '../../workspace/sharing/ci/ci-guide';
import { addResultsJob, gitlabProjectOf } from '../../workspace/sharing/ci/ci-wiring';
import { writeResultsWorkflow } from '../../workspace/sharing/ci/github-wiring';
import { guideStepsViewOf, stepNumber } from '../../report/pages/ci-guide/ci-guide-view';
import { shortPipelineFile } from '../../report/pages/ci-guide/steps/ci-guide-step';
import { diagnoseCiLog } from '../../workspace/sharing/ci/ci-log-diagnosis';
import { HUB_TOKEN_VARIABLE } from '../../workspace/sharing/hub-collect';
import { DeclarationRefused, writeDeclarations, type Declaration } from '../../workspace/registry/declaration-writing';
import type { ProjectChoice } from '../../workspace/registry/applications/project-choices';
import { jsonAnswer, type BodyFields, type ControlAnswer } from './control-answer';

export interface HubControlSurroundings {
  /** Every project the server knows, each with what its file declares. */
  readonly choices: () => readonly ProjectChoice[];
  /** None where no results are kept: nothing to publish then. */
  readonly store: () => ProjectStore | undefined;
  readonly git: Git;
  readonly translate: Translate<MessageKey>;
  readonly now: () => Date;
  /** The build of the library that renders the pages: another than the last publication's renders them anew. */
  readonly build: string;
  /** Writes an owner's pages in a clone of its repository; none, it gets the data alone. */
  readonly site?: (clone: string, descriptor: HubDescriptor) => void;
}

/** How long a repository's head read stays good: each page asks, git is asked once a minute at most. */
const HEAD_FRESH_MS = 60_000;

/** An owner's projects, as what the repository will hold, and the lines each file gets. */
interface Resolved {
  readonly descriptor: HubDescriptor;
  readonly members: readonly ProjectChoice[];
  readonly declarations: (project: ProjectChoice, url: string | undefined) => Declaration[];
}

/**
 * The repository of an application, or of a project alone, from the pages: associating it — the access
 * read first, then a `"hub"` line in each service's file, all or none —, publishing to it and fetching from it. The server writes in
 * the projects' files, and pushes or fetches nothing the user did not ask for.
 */
export class HubControl {
  /** What each repository's head was last read to be, and when: a page opened again does not ask git again. */
  private readonly heads = new Map<string, { readonly at: number; readonly commit: string | undefined }>();
  /** What each head brings in cases, read once: the page asks again every few seconds, the head seldom moves. */
  private readonly casesAt = new Map<string, ToldCasesNews[]>();

  constructor(private readonly surroundings: HubControlSurroundings) {}

  /** What the page of an application, or of a project of none, says of its repository. */
  viewOf(owner: HubOwner): HubView | undefined {
    const resolved = this.resolve(owner);
    if (resolved === undefined) return undefined;
    const view = this.exchangesWith(resolved);
    return { ...view, ...(view.url === undefined ? {} : { url: withoutCredentials(view.url) }), ...(view.refused === undefined ? {} : { refused: { ...view.refused, address: withoutCredentials(view.refused.address) } }) };
  }

  private exchangesWith(resolved: Resolved): HubView {
    const state = hubStateOf(resolved.members);
    const store = this.surroundings.store();
    if (state.url === undefined || store === undefined) return state;
    const publishedAt = HubLog.publications(store.root).lastAt(state.url);
    const fetchedAt = HubLog.fetches(store.root).lastAt(state.url);
    const projects = storedProjectsOf(resolved.members.filter((member) => projectAtAnotherAddress(store, member) === undefined));
    const pending = pendingPublication(store, projects, { ...(publishedAt !== undefined ? { at: publishedAt } : {}), ...new HubMemory(store.root).of(state.url) }, this.surroundings.build);
    return { ...state, ...(publishedAt !== undefined ? { publishedAt } : {}), ...(fetchedAt !== undefined ? { fetchedAt } : {}), ...(pending !== undefined ? { pending } : {}) };
  }

  /** `{ owner, url }`: the repository read, then written in every file; an empty URL takes it out. */
  associate(fields: BodyFields): ControlAnswer {
    const { owner, url } = request(fields);
    const resolved = owner === undefined ? undefined : this.resolve(owner);
    if (resolved === undefined) return refused(404, this.surroundings.translate('hub.unknown'));
    const wanted = url === '' ? undefined : url;
    let publishesPages: boolean | undefined;
    if (wanted !== undefined) {
      if (withoutCredentials(wanted) !== wanted) return refused(409, this.surroundings.translate('hub.refusal.credentials'));
      if (!isUsable(resolved.descriptor)) return refused(409, this.refusalSaid('unusable-name', '', resolved.descriptor.name));
      const access = inspectHub(wanted, this.surroundings.git);
      if (!access.reachable) return refused(409, this.refusalSaid(access.refusal, '', resolved.descriptor.name), gitTextOf(access.refusal, access.said));
      if (access.holds !== undefined && !hubTakes(access.holds, resolved.descriptor, storedProjectsOf(resolved.members))) {
        const [refusal, holds] = occupiedBy(access.holds);
        return refused(409, this.refusalSaid(refusal, holds, resolved.descriptor.name));
      }
      publishesPages = access.publishesPages;
    }
    try {
      const written = writeDeclarations(resolved.members.map((project) => ({ project, declarations: resolved.declarations(project, wanted) })));
      return jsonAnswer({ written: written.filter(({ outcome }) => outcome !== 'unchanged').map(({ project, file, outcome }) => ({ project: project.name, file, outcome })), ...(publishesPages === undefined ? {} : { publishesPages }) });
    } catch (error) {
      if (error instanceof DeclarationRefused) return refused(409, this.surroundings.translate('arrange.refused', { project: error.project.name, reason: error.reason }));
      throw error;
    }
  }

  /** `{ owner, pages }`: the owner's projects, from this machine's store, sent to the repository they declare; `pages` when the user chose. */
  publish(fields: BodyFields): ControlAnswer {
    const { owner } = request(fields);
    const resolved = owner === undefined ? undefined : this.resolve(owner);
    if (resolved === undefined) return refused(404, this.surroundings.translate('hub.unknown'));
    const { url } = hubStateOf(resolved.members);
    if (url === undefined) return refused(409, this.surroundings.translate('hub.none'));
    const store = this.surroundings.store();
    if (store === undefined) return refused(409, this.surroundings.translate('hub.noStore'));
    try {
      refuseUnknownIdentity(resolved.members);
      refuseCopiedIdentity(resolved.members, store);
      const { site } = this.surroundings;
      const published = publishToHub(
        {
          url,
          descriptor: resolved.descriptor,
          projects: storedProjectsOf(resolved.members),
          store,
          ...(typeof fields.pages === 'boolean' ? { pages: fields.pages } : {}),
          ...(site !== undefined ? { site: (clone: string) => site(clone, resolved.descriptor) } : {}),
        },
        this.surroundings.git,
        this.surroundings.now(),
      );
      this.heads.delete(url);
      rememberPublication(store, url, published, this.surroundings.build, this.surroundings.now());
      return jsonAnswer({ ...published, url: withoutCredentials(url) });
    } catch (error) {
      return this.refusedExchange(error, resolved.descriptor.name);
    }
  }

  /** `{ owner }`: what the owner's repository holds, merged into this machine's store — never without being asked. */
  fetch(fields: BodyFields): ControlAnswer {
    const { owner } = request(fields);
    const resolved = owner === undefined ? undefined : this.resolve(owner);
    if (resolved === undefined) return refused(404, this.surroundings.translate('hub.unknown'));
    const { url } = hubStateOf(resolved.members);
    if (url === undefined) return refused(409, this.surroundings.translate('hub.none'));
    const store = this.surroundings.store();
    if (store === undefined) return refused(409, this.surroundings.translate('hub.noStore'));
    try {
      refuseUnknownIdentity(resolved.members);
      const fetched = fetchFromHub({ url, descriptor: resolved.descriptor, projects: storedProjectsOf(resolved.members) }, store, this.surroundings.git);
      HubLog.fetches(store.root).record(url, this.surroundings.now());
      this.heads.delete(url);
      const { commit, publishesPages } = fetched;
      new HubMemory(store.root).remember(url, { ...(commit === undefined ? {} : { head: commit }), ...(publishesPages === undefined ? {} : { pages: publishesPages }) });
      return jsonAnswer({ ...fetched, url: withoutCredentials(url) });
    } catch (error) {
      return this.refusedExchange(error, resolved.descriptor.name);
    }
  }

  /**
   * `{ owner }`: whether the repository holds results this machine has not seen — `new` once it has
   * exchanged with it, `first` before. Only its head is read (`ls-remote`), until it moves: `new` then tells the cases
   * the repository brings, read once from a clone — merging still waits for the user's click. A repository git cannot
   * reach says nothing.
   */
  news(fields: BodyFields): ControlAnswer {
    const { owner } = request(fields);
    const resolved = owner === undefined ? undefined : this.resolve(owner);
    const url = resolved === undefined ? undefined : hubStateOf(resolved.members).url;
    const store = this.surroundings.store();
    if (url === undefined || store === undefined) return jsonAnswer({ news: 'none' });
    const remote = this.headOf(url);
    const known = new HubMemory(store.root).of(url).head;
    if (remote === undefined || remote === known) return jsonAnswer({ news: 'none' });
    const exchanged = known !== undefined || HubLog.fetches(store.root).lastAt(url) !== undefined || HubLog.publications(store.root).lastAt(url) !== undefined;
    if (!exchanged) return jsonAnswer({ news: 'first' });
    const cases = this.casesOf(url, remote, store);
    return jsonAnswer({ news: 'new', ...(cases.length > 0 ? { cases } : {}) });
  }

  private casesOf(url: string, head: string, store: ProjectStore): ToldCasesNews[] {
    const key = `${url}@${head}`;
    const known = this.casesAt.get(key);
    if (known !== undefined) return known;
    const told = toldCasesNews(readCasesNews(url, store, this.surroundings.git) ?? [], this.surroundings.translate);
    this.casesAt.set(key, told);
    return told;
  }

  /**
   * `{ owner }`: the guide to feed the repository from the CI, read anew at each opening — the user changes
   * files and the forge's settings meanwhile — its steps as their view, which the page draws. `supported: false` off
   * GitLab and GitHub, which the guide does not wire.
   */
  guide(fields: BodyFields): ControlAnswer {
    const { owner } = request(fields);
    const resolved = owner === undefined ? undefined : this.resolve(owner);
    if (resolved === undefined) return refused(404, this.surroundings.translate('hub.unknown'));
    const { url } = hubStateOf(resolved.members);
    if (url === undefined) return refused(409, this.surroundings.translate('hub.none'));
    const guide = this.guideFor(url, resolved.members);
    return jsonAnswer(guide === undefined ? { supported: false } : { supported: true, steps: guideStepsViewOf(guide) });
  }

  /**
   * `{ owner, log }`: what a failed job's log shows went wrong, each with the step to do again. Read here,
   * on this machine: the log holds the team's paths and names, and no rule needs more than its text.
   */
  diagnose(fields: BodyFields): ControlAnswer {
    const { owner } = request(fields);
    const { log } = fields;
    const resolved = owner === undefined ? undefined : this.resolve(owner);
    if (resolved === undefined || typeof log !== 'string') return refused(404, this.surroundings.translate('hub.unknown'));
    const url = hubStateOf(resolved.members).url ?? '';
    const guide = this.guideFor(url, resolved.members);
    const results = gitlabProjectOf(url)?.path ?? '';
    const translate = this.surroundings.translate;
    const diagnoses = diagnoseCiLog(log).map(({ failure, step, then }) => ({
      ...(step !== undefined && guide !== undefined ? { step, number: stepNumber(step, guide) } : {}),
      said: [translate(`hub.guide.trouble.${failure}` as MessageKey, { results, variable: HUB_TOKEN_VARIABLE }), ...(then !== undefined ? [translate(`hub.guide.trouble.then.${then}`)] : [])].join(' '),
    }));
    return jsonAnswer(diagnoses.length === 0 ? { diagnoses, said: this.surroundings.translate('hub.guide.trouble.unknown') } : { diagnoses });
  }

  /** The guide's steps for the guide's page; none without a repository associated, or off GitLab and GitHub. */
  guideOf(owner: HubOwner): CiGuide | undefined {
    const resolved = this.resolve(owner);
    const url = resolved === undefined ? undefined : hubStateOf(resolved.members).url;
    return resolved === undefined || url === undefined ? undefined : this.guideFor(url, resolved.members);
  }

  /**
   * `{ owner, root }`: the results job added to the pipeline of one of the owner's repositories, or its results
   * workflow written on GitHub — only one the guide listed, so the page cannot have the server write anywhere else.
   */
  wire(fields: BodyFields): ControlAnswer {
    const { owner } = request(fields);
    const { root } = fields;
    const resolved = owner === undefined ? undefined : this.resolve(owner);
    if (resolved === undefined) return refused(404, this.surroundings.translate('hub.unknown'));
    const { url } = hubStateOf(resolved.members);
    const guide = url === undefined ? undefined : this.guideFor(url, resolved.members);
    const repository = guide?.repositories.find((candidate) => candidate.root === root && candidate.project !== undefined);
    if (guide === undefined || repository === undefined) return refused(404, this.surroundings.translate('hub.unknown'));
    const { file, added } = guide.forge === 'github' ? writeResultsWorkflow(repository.root, repository.reports, guide.results) : addResultsJob(repository.root, guide.results, guide.pages);
    const written = guide.forge === 'github' ? 'hub.guide.github.written' : 'hub.guide.written';
    return jsonAnswer({ file, added, said: this.surroundings.translate(written, { file: shortPipelineFile(repository.root, guide.forge) }) });
  }

  private guideFor(url: string, members: readonly ProjectChoice[]): CiGuide | undefined {
    const store = this.surroundings.store();
    const pages = store !== undefined && new HubMemory(store.root).of(url).pages === true;
    return ciGuideOf({ url, pages }, members, this.surroundings.git);
  }

  private headOf(url: string): string | undefined {
    const now = this.surroundings.now().getTime();
    const cached = this.heads.get(url);
    if (cached !== undefined && now - cached.at < HEAD_FRESH_MS) return cached.commit;
    const commit = remoteHead(url, this.surroundings.git);
    this.heads.set(url, { at: now, commit });
    return commit;
  }

  private refusedExchange(error: unknown, name: string): ControlAnswer {
    if (error instanceof HubRefused) return refused(409, this.refusalSaid(error.refusal, error.said, name), gitTextOf(error.refusal, error.said));
    if (error instanceof NewerStore) return refused(409, this.surroundings.translate('history.storeNewer'));
    throw error;
  }

  private refusalSaid(refusal: Parameters<typeof refusalKey>[0], holds: string, name: string): string {
    return this.surroundings.translate(refusalKey(refusal), { holds, name });
  }

  private resolve(owner: HubOwner): Resolved | undefined {
    const choices = this.surroundings.choices().filter((choice) => choice.stored !== true);
    const hubLine = (url: string | undefined): Declaration => ({ key: 'hub', ...(url !== undefined ? { value: url } : {}) });
    if (owner.kind === 'application') {
      const members = choices.filter((choice) => choice.application === owner.name);
      return members.length === 0 ? undefined : { descriptor: { kind: 'application', name: owner.name }, members, declarations: (_project, url) => [hubLine(url)] };
    }
    const project = choices.find((choice) => choice.id === owner.id);
    if (project === undefined) return undefined;
    if (owner.joining === undefined || owner.joining.trim() === '') return { descriptor: { kind: 'project', name: project.name, id: projectIdOf(project) }, members: [project], declarations: (_project, url) => [hubLine(url)] };
    const application = owner.joining.trim();
    // Joining, the project declares its application after its repository: the application stays first in its file.
    const members = [...choices.filter((choice) => choice.application === application && choice.id !== project.id), project];
    return {
      descriptor: { kind: 'application', name: application },
      members,
      declarations: (member, url) => (member.id === project.id ? [hubLine(url), { key: 'application', value: application }] : [hubLine(url)]),
    };
  }
}

/** The projects of the store behind these members: two folders of one name are one project there. */
function storedProjectsOf(members: readonly ProjectChoice[]): string[] {
  return [...new Set(members.map((member) => projectIdOf(member)))];
}

function request(fields: BodyFields): { owner?: HubOwner; url: string } {
  const parsed = fields as { owner?: Partial<{ kind: string; name: string; id: string; joining: string }>; url?: unknown };
  const url = typeof parsed.url === 'string' ? parsed.url.trim() : '';
  const owner = parsed.owner;
  if (owner?.kind === 'application' && typeof owner.name === 'string') return { owner: { kind: 'application', name: owner.name }, url };
  if (owner?.kind === 'project' && typeof owner.id === 'string') return { owner: { kind: 'project', id: owner.id, ...(typeof owner.joining === 'string' ? { joining: owner.joining } : {}) }, url };
  return { url };
}

function refused(status: number, said: string, detail?: string): ControlAnswer {
  return { status, body: JSON.stringify({ said, ...(detail !== undefined ? { detail } : {}) }), contentType: 'application/json; charset=utf-8' };
}
