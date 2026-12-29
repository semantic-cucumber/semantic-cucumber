import { originIn } from './copied-identity';
import { projectDeclaredIn } from './declared-project';
import { isStoredProjectPath, projectIdOf, type NamedProjectFolder } from './project-identity';
import { comparedRepositories } from './project-origin';

/** The folders of each project, in their order: one id, but for a copy of another repository, which is no clone. */
export function clonesByProject<Clone extends NamedProjectFolder>(folders: readonly Clone[]): readonly (readonly Clone[])[] {
  const projects: { readonly id: string; readonly clones: Clone[] }[] = [];
  for (const folder of folders) {
    const id = projectIdOf(folder);
    const project = projects.find((known) => known.id === id && !isACopyOf(known.clones[0]!, folder));
    if (project === undefined) projects.push({ id, clones: [folder] });
    else project.clones.push(folder);
  }
  return projects.map(({ clones }) => clones);
}

function isACopyOf(one: NamedProjectFolder, other: NamedProjectFolder): boolean {
  // The store lists a project by itself only when no folder of the machine is a clone of it.
  if (isStoredProjectPath(one.path) || isStoredProjectPath(other.path)) return true;
  if (projectDeclaredIn(one.path) === undefined || projectDeclaredIn(other.path) === undefined) return false;
  return comparedRepositories(originIn(one.path), originIn(other.path)) === 'another';
}
