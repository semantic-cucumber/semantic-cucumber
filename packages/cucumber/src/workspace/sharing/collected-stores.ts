import fs from 'node:fs';
import path from 'node:path';
import { ProjectStore, type StoredProject } from '../history/project-store';
import type { HubDescriptor } from './hub-descriptor';
import { HubRefused } from './hub-refused';
import { mergeProject } from './store-merge';

const SKIPPED = new Set(['node_modules', '.git']);

/**
 * The stores CI jobs left in their artifacts, found anywhere under a folder: an artifact keeps the path
 * the job wrote it at, which the collecting job does not know.
 */
export function storesUnder(folder: string): string[] {
  if (!fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) return [];
  if (new ProjectStore(folder).projects().length > 0) return [folder];
  return fs
    .readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !SKIPPED.has(entry.name))
    .flatMap((entry) => storesUnder(path.join(folder, entry.name)));
}

/** Whether a project's results belong in a repository: one of its application's services, or the project itself. */
export function belongsTo(descriptor: HubDescriptor, project: StoredProject): boolean {
  return descriptor.kind === 'application' ? project.application === descriptor.name : project.name === descriptor.name;
}

/** What gathering found: the projects merged, and those turned away because they belong elsewhere. */
export interface Gathered {
  readonly projects: readonly string[];
  readonly foreign: readonly string[];
}

/**
 * Merges the stores into one, keeping only the projects the repository is for: a pipeline that triggers the
 * collection by mistake cannot write another application's results into it. Stores holding a symbolic link are refused
 * whole: through a link, the merge would carry a file of the runner into the repository.
 */
export function gatherStores(roots: readonly string[], descriptor: HubDescriptor, into: ProjectStore): Gathered {
  if (roots.some(folderHoldsLinks)) throw new HubRefused('holds-links', '');
  const projects = new Set<string>();
  const foreign = new Set<string>();
  for (const root of roots) {
    const store = new ProjectStore(root);
    for (const project of store.projects()) {
      if (!belongsTo(descriptor, project)) {
        foreign.add(project.name);
        continue;
      }
      mergeProject(store, into, project.id);
      projects.add(project.id);
    }
  }
  return { projects: [...projects].sort(), foreign: [...foreign].sort() };
}

function folderHoldsLinks(folder: string): boolean {
  return fs.readdirSync(folder, { withFileTypes: true }).some((entry) => entry.isSymbolicLink() || (entry.isDirectory() && folderHoldsLinks(path.join(folder, entry.name))));
}
