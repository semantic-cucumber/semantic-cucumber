import type { ProjectChoice } from '../../../workspace/registry/applications/project-choices';

export function applicationHref(application: string): string {
  return `/applications/${encodeURIComponent(application)}/`;
}

/** Where a project leads: its home when served live, else its last report — written, or kept in the store; nowhere without either. */
export function projectHref(project: ProjectChoice): string | undefined {
  const base = `/projects/${encodeURIComponent(project.id)}/`;
  if (project.id === '') return undefined;
  // A project kept in the store has its home too, read from its last run: the rail leads there as for a live one.
  if (project.live === true || project.stored === true) return `${base}home`;
  return project.report === undefined ? undefined : base;
}
