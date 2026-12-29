import { gitRunner } from '../../../../workspace/history/git-run';
import { readableStore, type ProjectStore, type StoredProject } from '../../../../workspace/history/project-store';
import { machineMeasurer, machineStoreRoot } from '../../../../workspace/history/run-history';
import type { ProjectSnapshot } from '../../../../workspace/history/trends/project-snapshot';
import { projectAtAnotherAddress } from '../../../../workspace/registry/identity/copied-identity';
import { identityIsUnknown } from '../../../../workspace/registry/identity/declared-project';
import { formerIdsOf } from '../../../../workspace/registry/identity/former-ids';
import { projectIdOf, shownNameOf, type NamedProjectFolder } from '../../../../workspace/registry/identity/project-identity';
import { originOf, shareAPlace, type ProjectOrigin } from '../../../../workspace/registry/identity/project-origin';
import { ProjectRegistry } from '../../../../workspace/registry/project-registry';
import type { ProjectsAccess } from '../../../../workspace/registry/user-registry';

/** The project here bears the id of one whose code lies at another address. */
export interface OtherAddress {
  readonly kind: 'otherAddress';
  readonly id: string;
  readonly name: string;
  readonly origin: ProjectOrigin;
  readonly other: Pick<StoredProject, 'name' | 'repository' | 'pathInRepository'>;
}

/** The project here was played under another id, which still keeps runs. */
export interface FormerId {
  readonly kind: 'formerId';
  readonly id: string;
  readonly name: string;
  readonly formerId: string;
  /** The most recent first. */
  readonly runs: readonly ProjectSnapshot[];
  /** What the history held when it was shown: nothing else is deleted. */
  readonly content: string;
  /** The runs of them that this machine did not play. */
  readonly playedElsewhere: ReadonlySet<ProjectSnapshot>;
  /** The other folders of this machine that still bear the former id. */
  readonly otherClones: readonly string[];
  /** The former id is that of a project at another address: its runs are not all of this folder. */
  readonly isOfAnotherProject: boolean;
  /** A person already said that both ids are this project's: the folder went from a branch to another. */
  readonly isAcrossBranches: boolean;
}

export type IdentityDoubt = OtherAddress | FormerId;

/** What only a person can tell of the project, before a run joins a history; none when there is nothing to ask. */
export function identityDoubtOf(project: NamedProjectFolder, access: ProjectsAccess): IdentityDoubt | undefined {
  const store = readableStore(machineStoreRoot(access));
  if (store === undefined || identityIsUnknown(project.path)) return undefined;
  return otherAddressOf(project, store) ?? formerIdOf(project, store, access);
}

function otherAddressOf(project: NamedProjectFolder, store: ProjectStore): OtherAddress | undefined {
  const origin = originOf(gitRunner(project.path));
  const other = projectAtAnotherAddress(store, project, () => origin);
  return other === undefined ? undefined : { kind: 'otherAddress', id: other.id, name: shownNameOf(project), origin, other };
}

function formerIdOf(project: NamedProjectFolder, store: ProjectStore, access: ProjectsAccess): FormerId | undefined {
  const folders = new ProjectRegistry(access.file).list();
  const folder = folders.find((registered) => registered.path === project.path);
  const id = projectIdOf(project);
  if (folder === undefined) return undefined;
  const { ownIds = [] } = folder;
  const machine = machineMeasurer(access);
  for (const formerId of formerIdsOf(folder)) {
    const kept = store.described(formerId);
    const runs = runsOf(store, formerId);
    const playedElsewhere = new Set(runs.filter(({ measuredBy }) => measuredBy.kind !== machine.kind || measuredBy.id !== machine.id));
    // A run of part of the suite, or refused, leaves none: those kept there are then nobody's here to sort.
    if (kept === undefined || runs.length === playedElsewhere.size || store.shareAFolder(formerId, id)) continue;
    const isOfAnotherProject = !shareAPlace(originOf(gitRunner(project.path)), kept);
    const isAcrossBranches = !isOfAnotherProject && ownIds.includes(id) && ownIds.includes(formerId);
    const otherClones = folders.filter((other) => other.path !== project.path && projectIdOf(other) === formerId).map((other) => other.path);
    return { kind: 'formerId', id, name: shownNameOf(project), formerId, runs, content: store.history.contentOf(formerId), playedElsewhere, otherClones, isOfAnotherProject, isAcrossBranches };
  }
  return undefined;
}

function runsOf(store: ProjectStore, projectId: string): readonly ProjectSnapshot[] {
  const played = store.history.tracks(projectId).flatMap((track) => store.history.track(projectId, track).filter(({ origin }) => origin === 'run'));
  return played.sort((left, right) => right.at.localeCompare(left.at));
}
