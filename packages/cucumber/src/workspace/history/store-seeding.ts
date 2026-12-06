import path from 'node:path';
import { ReportsLayout } from '../../configuration/project/reports-layout';
import { projectApplication } from '../registry/applications/project-application';
import { NO_BRANCH } from './history-directory';
import { storeIdOf, type ProjectStore } from './project-store';
import { holdsAWholeRun } from './whole-run';

/** A project of the registry, as the seeding reads it. */
export interface SeededProject {
  readonly path: string;
  readonly name: string;
  readonly model?: string;
  /** Its run file: where its launch writes it, else beside its last report. */
  readonly runFile?: string;
}

/**
 * Gives a project of the registry its place in the store before its next run: its description, and its
 * last model and run under the branch checked out. A project the store already knows is left as it is — its runs keep
 * it up to date —, so the seeding costs nothing once done.
 */
export function seedStore(store: ProjectStore, projects: readonly SeededProject[], branchOf: (projectPath: string) => string | null): void {
  const known = new Set(store.projects().map((project) => project.id));
  for (const project of projects) {
    const id = storeIdOf(project.name);
    if (known.has(id)) continue;
    try {
      if (project.model !== undefined && project.runFile !== undefined && holdsAWholeRun({ model: project.model, run: project.runFile })) {
        store.keepLatest(id, branchOf(project.path) ?? NO_BRANCH, { model: project.model, run: project.runFile });
      }
      const application = projectApplication(project.path);
      store.describe({ id, name: project.name, ...(application !== undefined ? { application } : {}) });
      known.add(id);
    } catch {
      // Seeded at the next start; its next run does it anyway.
    }
  }
}

/** The run file of a registered project: where its launch writes it, else beside its last report. */
export function registeredRunFile(project: { readonly report?: string; readonly launch?: { readonly runFile: string } }): string | undefined {
  if (project.launch !== undefined) return project.launch.runFile;
  return project.report === undefined ? undefined : ReportsLayout.of(path.dirname(project.report)).runFile;
}
