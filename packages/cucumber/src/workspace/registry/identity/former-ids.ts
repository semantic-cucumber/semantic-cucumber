import { projectIdOf, type NamedProjectFolder } from './project-identity';

/** A folder of the machine, with the ids it was played under before the one it has. */
export interface FolderWithItsPast extends NamedProjectFolder {
  readonly lastRun?: string;
  readonly formerIds?: readonly string[];
}

/** The ids a folder was played under and no longer has: only a run tells that a history is its own. */
export function formerIdsOf(folder: FolderWithItsPast): readonly string[] {
  const { formerIds = [], lastRun, projectId } = folder;
  const played = lastRun === undefined || projectId === undefined ? formerIds : [...formerIds, projectId];
  const id = projectIdOf(folder);
  return [...new Set(played)].filter((former) => former !== id);
}
