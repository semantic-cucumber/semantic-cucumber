interface MemberCandidate {
  readonly path: string;
  readonly name: string;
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
 * The services of an application among `projects`, one by name: the store keeps one project by name, so two folders
 * of one name already share their runs, and two members would draw every exchange of the service twice. The folder
 * read is the one whose run is the most recent, else the first listed.
 */
export function applicationMembersOf<Project extends MemberCandidate>(projects: readonly Project[], application: string): ApplicationMembers<Project> {
  const declaring = projects.filter((project) => project.application === application);
  const read = new Map<string, Project>();
  for (const project of declaring) {
    const former = read.get(project.name);
    if (former === undefined || ranAfter(project, former)) read.set(project.name, project);
  }
  const members = declaring.filter((project) => read.get(project.name) === project);
  const copies = members.flatMap((member) => {
    const setAside = declaring.filter((project) => project.name === member.name && project !== member).map((project) => project.path);
    return setAside.length === 0 ? [] : [{ name: member.name, read: member.path, setAside }];
  });
  return { members, copies };
}

/** The folders left aside for the one read at `read`, as a service of the page carries them; nothing for a service one folder holds. */
export function foldersSetAside(copies: readonly ServiceCopies[], read: string): { readonly setAside?: readonly string[] } {
  const setAside = copies.find((service) => service.read === read)?.setAside;
  return setAside === undefined ? {} : { setAside };
}

function ranAfter(project: MemberCandidate, former: MemberCandidate): boolean {
  return project.lastRun !== undefined && (former.lastRun === undefined || project.lastRun > former.lastRun);
}
