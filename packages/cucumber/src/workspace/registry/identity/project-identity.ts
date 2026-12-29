import fs from 'node:fs';
import { identityIsUnknown, projectDeclaredIn } from './declared-project';
import { idDerivedFrom } from './project-id';
import { projectFolderOf, projectName } from '../project-name';

export interface NamedProjectFolder {
  readonly path: string;
  readonly name: string;
  /** Its id and the name it is shown under, as the registry last knew them: read where its folder is missing. */
  readonly projectId?: string;
  readonly shownName?: string;
}

/** The one id of a project: the folder of the store and of the shared repository, the address of the server. */
export function projectIdOf(project: NamedProjectFolder): string {
  if (isStoredProjectPath(project.path)) return project.path.slice(STORED_PROJECT.length);
  return projectDeclaredIn(project.path)?.id ?? (readsItsIdentity(project) ? undefined : project.projectId) ?? idDerivedFrom(project.name);
}

/**
 * The name to show, which the project may choose. Its `name` stays the one of its package, by which the files of its
 * runs, its containers and the domain of a suite without folders are named: choosing another moves none of them.
 */
export function shownNameOf(project: NamedProjectFolder): string {
  return projectDeclaredIn(project.path)?.name ?? (readsItsIdentity(project) ? undefined : project.shownName) ?? project.name;
}

/** Whether its own file says which project this is, or says by its absence that the name does. */
export function readsItsIdentity({ path }: NamedProjectFolder): boolean {
  return fs.existsSync(path) && !identityIsUnknown(path);
}

/** The names a report is built with: the one that files and domains bear, the one shown. */
export function namesOf(project: NamedProjectFolder): { readonly project: string; readonly shownName: string } {
  return { project: project.name, shownName: shownNameOf(project) };
}

/** The id the project of this folder has without declaring one, whichever suite the command was given. */
export function undeclaredIdOf(root: string, cwd: string = process.cwd()): string {
  return idDerivedFrom(projectName(projectFolderOf(root, cwd) === cwd ? root : cwd, cwd));
}

const STORED_PROJECT = 'store:';

/** Where a project the store knows, with no clone on this machine, is said to lie: a name, never a folder to read. */
export function storedProjectPath(projectId: string): string {
  return `${STORED_PROJECT}${projectId}`;
}

export function isStoredProjectPath(projectPath: string): boolean {
  return projectPath.startsWith(STORED_PROJECT);
}
