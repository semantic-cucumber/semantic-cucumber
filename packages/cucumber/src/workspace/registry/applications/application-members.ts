import { projectIdOf, type NamedProjectFolder } from '../identity/project-identity';

interface MemberCandidate extends NamedProjectFolder {
  readonly application?: string;
  readonly lastRun?: string;
}

/** A service several folders hold: the one the application reads, those it leaves aside. */
export interface ServiceCopies {
  readonly name: string;
  readonly read: string;
  readonly setAside: readonly string[];
}

export interface ApplicationMembers<Project> {
  readonly members: readonly Project[];
  readonly copies: readonly ServiceCopies[];
}

/**
 * The services of an application among `projects`, one by id: the store keeps one project by id, so two folders
 * of one id already share their runs, and two members would draw every exchange of the service twice. The folder
 * read is the one whose run is the most recent, else the first listed.
 */
export function applicationMembersOf<Project extends MemberCandidate>(projects: readonly Project[], application: string): ApplicationMembers<Project> {
  const declaring = projects.filter((project) => project.application === application);
  const read = new Map<string, Project>();
  for (const project of declaring) {
    const former = read.get(projectIdOf(project));
    if (former === undefined || ranAfter(project, former)) read.set(projectIdOf(project), project);
  }
  const members = declaring.filter((project) => read.get(projectIdOf(project)) === project);
  const copies = members.flatMap((member) => {
    const setAside = declaring.filter((project) => projectIdOf(project) === projectIdOf(member) && project !== member).map((project) => project.path);
    return setAside.length === 0 ? [] : [{ name: member.name, read: member.path, setAside }];
  });
  return { members: namedApart(members), copies };
}

/** The map draws a service by its name: two that chose the same one are told apart by their ids. */
function namedApart<Project extends MemberCandidate>(members: readonly Project[]): readonly Project[] {
  return namedApartFrom([], members);
}

/** The projects drawn beside an application, told apart by their ids from its services, whose names stay as they are, and from one another. */
export function namedApartFrom<Project extends MemberCandidate>(services: readonly MemberCandidate[], beside: readonly Project[]): readonly Project[] {
  const bearers = new Map<string, Set<string>>();
  for (const project of [...services, ...beside]) bearers.set(project.name, (bearers.get(project.name) ?? new Set()).add(projectIdOf(project)));
  return beside.map((project) => ((bearers.get(project.name)?.size ?? 0) > 1 ? { ...project, name: `${project.name} (${projectIdOf(project)})` } : project));
}

/** The folders left aside for the one read at `read`, as a service of the page carries them; nothing for a service one folder holds. */
export function foldersSetAside(copies: readonly ServiceCopies[], read: string): { readonly setAside?: readonly string[] } {
  const setAside = copies.find((service) => service.read === read)?.setAside;
  return setAside === undefined ? {} : { setAside };
}

function ranAfter(project: MemberCandidate, former: MemberCandidate): boolean {
  return project.lastRun !== undefined && (former.lastRun === undefined || project.lastRun > former.lastRun);
}
