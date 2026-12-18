import { storeIdOf } from '../history/project-store';
import type { HubRefusal } from './hub-refused';
import type { HubDescriptor } from './hub-descriptor';
import type { HubDeclaration } from '../registry/declared-hub';

/** A project as publishing reads it: its name, the application it declares, the repository it declares. */
export interface HubCandidate extends HubDeclaration {
  readonly name: string;
  readonly application?: string;
}

/** Where a project's results go, as what, and the projects of the store that go with them. */
export interface HubTarget {
  readonly url: string;
  readonly descriptor: HubDescriptor;
  readonly projects: readonly string[];
}

/**
 * What publishing a project sends: its application's services when it has one — the repository is
 * the application's —, itself alone otherwise. None when it declares no repository.
 */
export function hubTargetOf(project: HubCandidate, peers: readonly HubCandidate[]): HubTarget | undefined {
  if (project.hub === undefined) return undefined;
  const { application } = project;
  if (application === undefined) return { url: project.hub, descriptor: { kind: 'project', name: project.name }, projects: [storeIdOf(project.name)] };
  const members = [project, ...peers.filter((peer) => peer.application === application && peer.name !== project.name)];
  return { url: project.hub, descriptor: { kind: 'application', name: application }, projects: [...new Set(members.map((member) => storeIdOf(member.name)))] };
}

const REFUSAL_KEYS = {
  'not-a-url': 'hub.refusal.notAUrl',
  denied: 'hub.refusal.denied',
  'not-found': 'hub.refusal.notFound',
  unreachable: 'hub.refusal.unreachable',
  'holds-another': 'hub.refusal.holdsAnother',
  'holds-files': 'hub.refusal.holdsFiles',
  'commit-failed': 'hub.refusal.commitFailed',
  'kept-moving': 'hub.refusal.keptMoving',
  'newer-format': 'hub.refusal.newerFormat',
  'holds-links': 'hub.refusal.holdsLinks',
} as const satisfies Record<HubRefusal, string>;

/** The catalog's words for a refusal: each tells the user something different to do. */
export function refusalKey(refusal: HubRefusal): (typeof REFUSAL_KEYS)[HubRefusal] {
  return REFUSAL_KEYS[refusal];
}
