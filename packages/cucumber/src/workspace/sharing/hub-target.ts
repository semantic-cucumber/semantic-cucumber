import { projectIdOf, type NamedProjectFolder } from '../registry/identity/project-identity';
import { identityIsUnknown } from '../registry/identity/declared-project';
import type { ProjectStore } from '../history/project-store';
import { originIn, projectAtAnotherAddress } from '../registry/identity/copied-identity';
import { pairSaid } from './store-merge';
import { HubRefused, type HubRefusal } from './hub-refused';
import type { HubDescriptor } from './hub-descriptor';
import type { HubDeclaration } from '../registry/declared-hub';

/** A project as publishing reads it: its folder and name, the application it declares, the repository it declares. */
export interface HubCandidate extends HubDeclaration, NamedProjectFolder {
  readonly application?: string;
}

/** Where a project's results go, as what, and the projects of the store that go with them. */
export interface HubTarget {
  readonly url: string;
  readonly descriptor: HubDescriptor;
  readonly projects: readonly string[];
}

/** Published under a guessed id, a project would take a repository its own id is then refused in. */
export function refuseUnknownIdentity(members: readonly NamedProjectFolder[]): void {
  const unknown = members.find((member) => identityIsUnknown(member.path));
  if (unknown !== undefined) throw new HubRefused('unknown-identity', unknown.path);
}

/** The store holds, under the id of a project at another address, results nobody said are its own. */
export function refuseCopiedIdentity(members: readonly NamedProjectFolder[], store: ProjectStore): void {
  for (const member of members) {
    const other = projectAtAnotherAddress(store, member);
    if (other !== undefined) throw new HubRefused('other-address', pairSaid(other.id, other, { ...originIn(member.path), name: member.path }));
  }
}

/**
 * What publishing a project sends: its application's services when it has one — the repository is
 * the application's —, itself alone otherwise. None when it declares no repository.
 */
export function hubTargetOf(project: HubCandidate, peers: readonly HubCandidate[]): HubTarget | undefined {
  if (project.hub === undefined) return undefined;
  const { application } = project;
  const id = projectIdOf(project);
  if (application === undefined) return { url: project.hub, descriptor: { kind: 'project', name: project.name, id }, projects: [id] };
  const members = publishedWith(project, peers);
  return { url: project.hub, descriptor: { kind: 'application', name: application }, projects: [...new Set(members.map((member) => projectIdOf(member)))] };
}

/** The projects whose results go together: the services of one application, or the project alone. */
export function publishedWith(project: HubCandidate, peers: readonly HubCandidate[]): readonly HubCandidate[] {
  return project.application === undefined ? [project] : [project, ...peers.filter((peer) => peer.application === project.application)];
}

const REFUSAL_KEYS = {
  'not-a-url': 'hub.refusal.notAUrl',
  denied: 'hub.refusal.denied',
  'not-found': 'hub.refusal.notFound',
  unreachable: 'hub.refusal.unreachable',
  'holds-another': 'hub.refusal.holdsAnother',
  'holds-files': 'hub.refusal.holdsFiles',
  'commit-failed': 'hub.refusal.commitFailed',
  'push-refused': 'hub.refusal.pushRefused',
  'protected-branch': 'hub.refusal.protectedBranch',
  'kept-moving': 'hub.refusal.keptMoving',
  'newer-format': 'hub.refusal.newerFormat',
  'newer-job-store': 'hub.refusal.newerJobStore',
  'holds-links': 'hub.refusal.holdsLinks',
  'unusable-name': 'hub.refusal.unusableName',
  'unknown-identity': 'hub.refusal.unknownIdentity',
  'other-address': 'hub.refusal.otherAddress',
} as const satisfies Record<HubRefusal, string>;

/** The catalog's words for a refusal: each tells the user something different to do. */
export function refusalKey(refusal: HubRefusal): (typeof REFUSAL_KEYS)[HubRefusal] {
  return REFUSAL_KEYS[refusal];
}
