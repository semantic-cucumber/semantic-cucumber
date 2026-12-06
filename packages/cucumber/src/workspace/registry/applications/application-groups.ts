/** What the grouping reads of a project. */
export interface GroupedProject {
  readonly application?: string;
  readonly lastRun?: string;
  readonly current: boolean;
  readonly front?: true;
}

/** An application and its projects, or — without a name — the projects of none. */
export interface ApplicationGroup<Project extends GroupedProject> {
  readonly application?: string;
  readonly projects: readonly Project[];
}

/**
 * The projects grouped by application, each group keeping their order, its fronts first — where its users
 * come in, as the map draws them: the current project's application first, then the others by their most recent run,
 * the projects of none last. Without any application declared,
 * one group of them all: a heading over every project would group nothing.
 */
export function applicationGroups<Project extends GroupedProject>(projects: readonly Project[]): ApplicationGroup<Project>[] {
  const named = new Map<string, Project[]>();
  const alone: Project[] = [];
  for (const project of projects) {
    if (project.application === undefined) alone.push(project);
    else named.set(project.application, [...(named.get(project.application) ?? []), project]);
  }
  const groups = [...named].map(([application, members]) => ({ application, projects: frontsFirst(members) }));
  groups.sort((left, right) => Number(hasCurrent(right)) - Number(hasCurrent(left)) || latestRun(right) - latestRun(left) || left.application.localeCompare(right.application));
  return alone.length === 0 ? groups : [...groups, { projects: alone }];
}

function frontsFirst<Project extends GroupedProject>(projects: readonly Project[]): Project[] {
  return [...projects.filter((project) => project.front === true), ...projects.filter((project) => project.front !== true)];
}

function hasCurrent(group: ApplicationGroup<GroupedProject>): boolean {
  return group.projects.some((project) => project.current);
}

function latestRun(group: ApplicationGroup<GroupedProject>): number {
  return Math.max(0, ...group.projects.map((project) => (project.lastRun === undefined ? 0 : Date.parse(project.lastRun) || 0)));
}
