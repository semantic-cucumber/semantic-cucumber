import { frontOfModel } from './applications/front-model';
import { projectInPlace } from './project-in-place';
import { ProjectRegistry } from './project-registry';
import { registryAllowed } from './registration';
import { isTemporaryFolder } from './temporary-folder';
import { userProjects, type ProjectsAccess } from './user-registry';

/** What the execution formatter left once the scenarios were played. */
export interface WrittenRun {
  readonly cwd: string;
  /** The suite's root, resolved. */
  readonly root: string;
  readonly report?: string;
  readonly model?: string;
  /** Narrowed to part of the suite by whoever launched it. */
  readonly partial?: boolean;
}

/**
 * Registers the project of a run the execution formatter reported: the project's own `cucumber-js`
 * chose that formatter, so its runs belong in the list as much as those of `semantic-cucumber run`.
 * Never fails the run.
 */
export function recordWrittenRun(run: WrittenRun, access: ProjectsAccess = userProjects(), now: Date = new Date()): void {
  if (!registryAllowed(access.env)) return;
  try {
    const project = projectInPlace({ cwd: run.cwd, root: run.root, rootGiven: true });
    // A copy in a temporary folder is no project of the user; the formatter has no console to say so, the command does.
    if (project === undefined || isTemporaryFolder(project.path, access.temporaryRoots ?? [])) return;
    const front = run.model === undefined ? undefined : frontOfModel(run.model);
    const written = {
      at: now,
      ...(run.report !== undefined ? { report: run.report } : {}),
      ...(run.model !== undefined ? { model: run.model } : {}),
      ...(run.partial === true ? { partial: true } : {}),
      ...(front === undefined ? {} : { front }),
    };
    new ProjectRegistry(access.file).record({ path: project.path, name: project.name, at: now, run: written });
  } catch {
    // The registry stays as it was; the next run records again.
  }
}
