import path from 'node:path';
import { ReportsLayout } from '../../configuration/project/reports-layout';
import { projectApplication } from '../registry/applications/project-application';
import { NO_BRANCH } from './branches/track-file-name';
import { usableRunConfig } from '../../configuration/project/run-config';
import { resolveStack } from '../../configuration/project/run-stacks';
import { branchOf, type GitRun } from './git-run';
import type { ProjectStore, StoredProject } from './project-store';
import { originOf, type ProjectOrigin } from '../registry/identity/project-origin';
import { projectIdOf, shownNameOf, type NamedProjectFolder } from '../registry/identity/project-identity';
import { identityIsUnknown } from '../registry/identity/declared-project';
import { frozenRunDate } from '../../model/judgements/project/project-glance';
import { modelPlayedPart } from './clone-run';

/** A project of the registry, as the seeding reads it. */
export interface SeededProject {
  readonly path: string;
  readonly name: string;
  readonly model?: string;
}

/**
 * Gives a project of the registry its place in the store before its next run: its description, and its
 * last model under the branch checked out. A project the store already knows is left as it is — its runs keep
 * it up to date —, so the seeding costs nothing once done.
 */
export function seedStore(store: ProjectStore, projects: readonly SeededProject[], gitOf: (projectPath: string) => GitRun): void {
  const known = new Set(store.projects().map((project) => project.id));
  for (const project of projects) {
    const id = projectIdOf(project);
    // Its id is not known: kept under the one its name gives, it would stand beside itself once the file reads again.
    if (known.has(id) || identityIsUnknown(project.path)) continue;
    try {
      const git = gitOf(project.path);
      const model = project.model;
      const at = model === undefined ? undefined : frozenRunDate({ model });
      if (model !== undefined && at !== undefined && modelPlayedPart({ model }) !== true) store.keepLatest(id, branchOf(git) ?? NO_BRANCH, { model, at });
      store.describe(descriptionOf(project, originOf(git)));
      known.add(id);
    } catch {
      // Seeded at the next start; its next run does it anyway.
    }
  }
}

/** A project as it describes itself now, and where its code comes from: what the store keeps beside its measures. */
export function descriptionOf(project: NamedProjectFolder, origin: ProjectOrigin): StoredProject {
  const application = projectApplication(project.path);
  const defaultStack = defaultStackOf(project.path);
  return { id: projectIdOf(project), name: shownNameOf(project), ...(application !== undefined ? { application } : {}), packageName: project.name, ...origin, ...(defaultStack !== undefined ? { defaultStack } : {}) };
}

function defaultStackOf(projectPath: string): string | undefined {
  try {
    return resolveStack(usableRunConfig(projectPath), undefined)?.label;
  } catch {
    return undefined;
  }
}

/** The run file of a registered project: where its launch writes it, else beside its last report. */
export function registeredRunFile(project: { readonly report?: string; readonly launch?: { readonly runFile: string } }): string | undefined {
  if (project.launch !== undefined) return project.launch.runFile;
  return project.report === undefined ? undefined : ReportsLayout.of(path.dirname(project.report)).runFile;
}
