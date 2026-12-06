import path from 'node:path';
import { applicationGroups } from '../../../../workspace/registry/applications/application-groups';
import type { ProjectChoice } from '../../../../workspace/registry/applications/project-choices';

/** A project as the title's menu lists it: in the order of the rail, and told apart from a namesake. */
export type MenuProject = ProjectChoice & { readonly where?: string };

/**
 * The projects of the title's menu, grouped by application as the rail groups them — the menu reads the order and
 * heads each group. Two projects of one name, two clones say, are told apart by the folder that holds them.
 */
export function projectMenu(projects: readonly ProjectChoice[]): MenuProject[] {
  const ordered = applicationGroups(projects).flatMap((group) => group.projects);
  const named = new Map<string, number>();
  for (const project of ordered) named.set(project.name, (named.get(project.name) ?? 0) + 1);
  return ordered.map((project) => ((named.get(project.name) ?? 0) > 1 ? { ...project, where: path.basename(path.dirname(project.path)) } : project));
}
