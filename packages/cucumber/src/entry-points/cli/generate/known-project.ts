import { idDerivedFrom } from '../../../workspace/registry/identity/project-id';
import type { NamedProjectFolder } from '../../../workspace/registry/identity/project-identity';
import { comparedRepositories, isTheSameFolder, originOf, type ProjectOrigin } from '../../../workspace/registry/identity/project-origin';
import { ProjectRegistry } from '../../../workspace/registry/project-registry';
import { registryAllowed } from '../../../workspace/registry/registration';
import type { ProjectsAccess } from '../../../workspace/registry/user-registry';
import type { GitRun } from '../../../workspace/history/git-run';
import { readableStore, type StoredProject } from '../../../workspace/history/project-store';
import { machineStoreRoot } from '../../../workspace/history/run-history';

/** What this machine knows of a project that declares no id yet. */
export interface KnownBefore {
  /** Played in this very folder: its history lies under the id its name gives. */
  readonly playedHere: boolean;
  /** The projects it may be a clone of, the likeliest first: a person says which, or none. */
  readonly candidates: readonly Candidate[];
}

export interface Candidate {
  readonly id: string;
  readonly name: string;
  /** Its code comes from the same folder of the same repository; otherwise the name alone is the same. */
  readonly proven: boolean;
  /** A folder of this machine that holds it. */
  readonly folder?: string;
}

export function knownBefore(project: NamedProjectFolder, access: ProjectsAccess, git: GitRun): KnownBefore {
  if (!registryAllowed(access.env)) return { playedHere: false, candidates: [] };
  const registry = new ProjectRegistry(access.file);
  if (registry.list().some(({ path, lastRun }) => path === project.path && lastRun !== undefined)) return { playedHere: true, candidates: [] };
  const folders = new Map(registry.byProject().map(({ id, clones }) => [id, clones[0]?.path]));
  const candidates = candidatesAmong(readableStore(machineStoreRoot(access))?.projects() ?? [], project.name, originOf(git));
  return { playedHere: false, candidates: candidates.map((candidate) => ({ ...candidate, ...(folders.get(candidate.id) === undefined ? {} : { folder: folders.get(candidate.id)! }) })) };
}

function candidatesAmong(kept: readonly StoredProject[], packageName: string, origin: ProjectOrigin): Candidate[] {
  const proven: Candidate[] = [];
  const possible: Candidate[] = [];
  for (const candidate of kept) {
    const repository = comparedRepositories(origin, candidate);
    if (isTheSameFolder(origin, candidate)) proven.push({ id: candidate.id, name: candidate.name, proven: true });
    // A namesake elsewhere in the same repository is another suite of it.
    else if (repository === 'unknown' && bearsTheName(candidate, packageName)) possible.push({ id: candidate.id, name: candidate.name, proven: false });
  }
  return [...proven, ...possible];
}

function bearsTheName(candidate: StoredProject, packageName: string): boolean {
  return candidate.name === packageName || candidate.packageName === packageName || candidate.id === idDerivedFrom(packageName);
}
