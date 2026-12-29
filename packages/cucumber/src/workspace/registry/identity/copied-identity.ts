import { gitRunner } from '../../history/git-run';
import type { ProjectStore, StoredProject } from '../../history/project-store';
import { isStoredProjectPath, projectIdOf, type NamedProjectFolder } from './project-identity';
import { originOf, shareAPlace, type ProjectOrigin } from './project-origin';

/**
 * The project the store keeps under the id of this one, when its code lies at a place nobody said is its own, an address or a
 * folder of its repository: a copied file, a namesake, another suite of the repository, or the same project moved. Only a person can tell, so nothing joins its history until then.
 */
export function projectAtAnotherAddress(store: ProjectStore, project: NamedProjectFolder, origin: () => ProjectOrigin = () => originIn(project.path)): StoredProject | undefined {
  if (isStoredProjectPath(project.path)) return undefined;
  const kept = store.described(projectIdOf(project));
  return kept === undefined || shareAPlace(origin(), kept) ? undefined : kept;
}

const origins = new Map<string, ProjectOrigin>();

// Asked by every page of the server: git is run once a folder, until it tells all it can.
export function originIn(folder: string): ProjectOrigin {
  const known = origins.get(folder);
  if (known !== undefined) return known;
  const origin = originOf(gitRunner(folder));
  if (origin.roots !== undefined && origin.repository !== undefined) origins.set(folder, origin);
  return origin;
}
