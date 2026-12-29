import { ProjectStore } from '../../history/project-store';
import { storeIsNewer } from '../../history/store-format';
import type { Git } from '../git-runner';
import { occupiedBy } from '../hub-access';
import { withFreshClone } from '../hub-clone';
import { hubTakes, readHubDescriptor, refuseUnusableName, writeHubDescriptor, type HubDescriptor } from '../hub-descriptor';
import { HubRefused, pushFailureOf } from '../hub-refused';
import { headOf } from '../hub-head';
import { holdsPagesPipeline, writeHubPipeline } from '../ci/pages-pipeline';
import { shareAnAddress } from '../../registry/identity/project-origin';
import { mergeProject, projectsAtAnotherAddress, refuseAnotherAddress } from '../store-merge';
import { publishesPages, type RepositoryPages } from './pages-outcome';
import { holdsPages, pagesDecisionOf, type PagesAsked } from './repository-pages';

/** What is published: where, as what, the projects of the store it carries. */
export interface Publication extends PagesAsked {
  readonly url: string;
  readonly descriptor: HubDescriptor;
  /** The ids in the store of the projects published: the application's services, or the project alone. */
  readonly projects: readonly string[];
  readonly store: ProjectStore;
  /** The project a person said is the one the repository holds, by an address of either: any other proves a slip. */
  readonly sameProject?: { readonly id: string; readonly address: string };
  /** Writes the repository's pages in a clone, when the team chose to publish them. */
  readonly site?: (clone: string) => void;
}

/** What a publication did: nothing when the repository already held it all. */
export interface Published {
  readonly pushed: boolean;
  readonly projects: number;
  readonly pages: RepositoryPages;
  /** The projects a CI job left out, at an address nobody said is theirs: there is no one to ask. */
  readonly leftOut?: readonly string[];
  /** The commit the repository stands on afterwards, whether this publication pushed it or found it there. */
  readonly commit?: string;
}

/** How many times a push refused because another machine published meanwhile is replayed. */
const ATTEMPTS = 3;

const IDENTITY = ['-c', 'user.name=semantic-cucumber', '-c', 'user.email=semantic-cucumber@localhost'];

/**
 * Publishes a store's projects to their repository: a fresh clone, the projects merged in — the
 * snapshots it lacks, the more recent last runs —, `hub.json`, one commit, a push. A push refused because another
 * machine published meanwhile starts over from a fresh clone: merging is adding, so it never conflicts. Nothing is
 * committed when nothing changed.
 */
export function publishToHub(publication: Publication, git: Git, now: Date = new Date()): Published {
  refuseUnusableName(publication.descriptor);
  for (let attempt = 1; ; attempt += 1) {
    const cloned = withFreshClone(publication.url, git, 'whole-history', (clone) => publishOnce(publication, clone, git, now));
    if ('refusal' in cloned) throw new HubRefused(cloned.refusal, cloned.said);
    if (cloned.result !== 'race') return cloned.result;
    if (attempt === ATTEMPTS) throw new HubRefused('kept-moving', '');
  }
}

function publishOnce({ url, descriptor, projects: asked, store, sameProject, site, ...pagesAsked }: Publication, clone: string, git: Git, now: Date): Published | 'race' {
  if (storeIsNewer(clone)) throw new HubRefused('newer-format', '');
  const found = readHubDescriptor(clone);
  if (found !== undefined && !hubTakes(found, descriptor, asked)) throw new HubRefused(...occupiedBy(found));
  const hub = new ProjectStore(clone);
  if (sameProject !== undefined) acceptAddressesOf(sameProject, hub, store);
  if (pagesAsked.unattended !== true) refuseAnotherAddress(store, hub, asked);
  const elsewhere = projectsAtAnotherAddress(store, hub, asked);
  const projects = asked.filter((id) => !elsewhere.some((project) => project.id === id));
  for (const project of projects) mergeProject(store, hub, project);
  const decision = pagesDecisionOf(clone, url, pagesAsked);
  writeHubDescriptor(clone, descriptor, decision.choice);
  // Written again at each publication: the same data gives the same pages, so they commit only when the data or
  // the library that renders them changed.
  if (publishesPages(decision.outcome) && site !== undefined) {
    site(clone);
    writeHubPipeline(clone, url);
  }
  const pages = { outcome: decision.outcome, left: !publishesPages(decision.outcome) && holdsPages(clone), served: holdsPagesPipeline(clone, url) };
  git(['add', '--all'], clone);
  if (git(['status', '--porcelain'], clone).stdout.trim() === '') return { pushed: false, projects: projects.length, pages, ...leftOutOf(elsewhere), ...commitOf(headOf(clone, git)) };
  const message = `semantic-cucumber: ${descriptor.name}, published ${now.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
  const committed = git([...(hasIdentity(clone, git) ? [] : IDENTITY), 'commit', '--quiet', '-m', message], clone);
  if (!committed.ok) throw new HubRefused('commit-failed', committed.stderr.trim());
  const pushed = git(['push', '--quiet', 'origin', 'HEAD'], clone);
  if (!pushed.ok) {
    const failure = pushFailureOf(pushed.stderr);
    if (failure === 'race') return 'race';
    throw new HubRefused(failure, pushed.stderr.trim());
  }
  return { pushed: true, projects: projects.length, pages, ...leftOutOf(elsewhere), ...commitOf(headOf(clone, git)) };
}

function acceptAddressesOf({ id, address }: { readonly id: string; readonly address: string }, hub: ProjectStore, store: ProjectStore): void {
  const [held, here] = [hub.described(id), store.described(id)];
  if (held !== undefined && [held, here].some((known) => known?.repository !== undefined && shareAnAddress({ repository: address }, known))) store.acceptOrigin(id, held);
}

function leftOutOf(elsewhere: readonly { readonly said: string }[]): { leftOut?: readonly string[] } {
  return elsewhere.length === 0 ? {} : { leftOut: elsewhere.map(({ said }) => said) };
}

function commitOf(commit: string | undefined): { commit?: string } {
  return commit === undefined ? {} : { commit };
}

/** Whether the user's git signs commits with a name of theirs: a machine without one still publishes. */
function hasIdentity(clone: string, git: Git): boolean {
  return git(['config', 'user.email'], clone).stdout.trim() !== '';
}
