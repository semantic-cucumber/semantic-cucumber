import { writeDeclarations, type DeclaringProject, type WrittenFile } from '../declaration-writing';

/** A project as the arrangement reads it: where its file is, and what it declares today. */
export interface ArrangedProject extends DeclaringProject {
  readonly application?: string;
}

/** What the arrangement changes in one project: the application it leaves, the one it joins — none on either side. */
export interface ApplicationChange {
  readonly project: ArrangedProject;
  readonly from?: string;
  readonly to?: string;
}

/** A change written: the file, and what became of it — a file left with nothing to declare goes. */
export interface WrittenChange extends ApplicationChange {
  readonly file: string;
  readonly outcome: WrittenFile['outcome'];
}

/**
 * What arranging `application` as `members` changes: a member joins it, from wherever it was; a project
 * of that application left out leaves it, for none; every other project stays where it is.
 */
export function arrangementChanges(projects: readonly ArrangedProject[], application: string, members: ReadonlySet<string>): ApplicationChange[] {
  return projects.flatMap((project): ApplicationChange[] => {
    const to = members.has(project.id) ? application : project.application === application ? undefined : project.application;
    if (to === project.application) return [];
    return [{ project, ...(project.application !== undefined ? { from: project.application } : {}), ...(to !== undefined ? { to } : {}) }];
  });
}

/** Writes the changes, all or none (`writeDeclarations`): half an application would be worse than none. */
export function writeArrangement(changes: readonly ApplicationChange[]): WrittenChange[] {
  const written = writeDeclarations(changes.map((change) => ({ project: change.project, declarations: [{ key: 'application' as const, ...(change.to !== undefined ? { value: change.to } : {}) }] })));
  return changes.map((change, index) => ({ ...change, file: written[index]!.file, outcome: written[index]!.outcome }));
}
