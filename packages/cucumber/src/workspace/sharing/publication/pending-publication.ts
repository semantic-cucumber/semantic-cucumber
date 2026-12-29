import type { ProjectStore } from '../../history/project-store';

/**
 * What a publication would send: the first one; a run of a clean tree since the last one; pages a newer
 * build of the library renders otherwise. `modified`: only runs of a modified tree since — not shared, the page says
 * to commit first.
 */
export type PendingPublication = 'first' | 'run' | 'library' | 'modified';

/** What this machine last published to a repository, and with which build. */
export interface LastPublication {
  readonly at?: Date;
  readonly build?: string;
  /** `false` when only the data went: another build of the library has nothing to render again. */
  readonly pages?: boolean;
}

/** What is left to publish of these projects of the store; nothing when the repository has it all. */
export function pendingPublication(store: ProjectStore, projects: readonly string[], last: LastPublication, build: string): PendingPublication | undefined {
  // A machine with nothing of these projects — a colleague who just cloned — has nothing to send yet.
  if (last.at === undefined) return projects.some((project) => store.keptRuns(project).mostRecent() !== undefined || store.history.tracks(project).length > 0) ? 'first' : undefined;
  const since = projects.flatMap((project) => store.history.tracks(project).flatMap((track) => store.history.track(project, track))).filter((snapshot) => new Date(snapshot.at) > (last.at as Date));
  if (since.some((snapshot) => !snapshot.revision.dirty)) return 'run';
  // A publication from before the build was kept may carry pages of any build.
  if (last.pages !== false && last.build !== build) return 'library';
  return since.length > 0 ? 'modified' : undefined;
}
