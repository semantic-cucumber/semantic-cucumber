import { createHash } from 'node:crypto';
import fs from 'node:fs';
import type { ProjectLaunch } from '../project-launch';
import { projectIdOf, shownNameOf, type NamedProjectFolder } from '../identity/project-identity';
import { projectHubDeclaration, type HubDeclaration } from '../declared-hub';
import { projectApplication } from './project-application';
import { ProjectRegistry } from '../project-registry';
import { registryAllowed } from '../registration';
import { userProjects, type ProjectsAccess } from '../user-registry';

/** A project the report's title offers to switch to. */
export interface ProjectChoice extends HubDeclaration {
  /** Its segment in `/projects/<id>/`. */
  readonly id: string;
  readonly name: string;
  readonly path: string;
  readonly projectId?: string;
  readonly shownName?: string;
  /** The last report it wrote, still on disk. */
  readonly report?: string;
  readonly lastRun?: string;
  /** Served live by the one server: its pages exist even before it wrote a report. */
  readonly live?: boolean;
  /** Its tests are running, started from its page: the server's pages say so wherever the project is listed. */
  readonly running?: boolean;
  /** The application it declares itself part of. */
  readonly application?: string;
  /** Known from the store only, without a clone on this machine: shown from its last run kept, to read. */
  readonly stored?: boolean;
  /** It lists pages and serves no API: where its application's users come in. */
  readonly front?: true;
  readonly current: boolean;
}

/**
 * The projects the report of `current` offers, the most recently used first, `current` among them even before
 * its first record. None when the registry is turned off or holds only this project: a menu of one would lie
 * about the interaction.
 */
export function projectChoices(current: NamedProjectFolder | undefined, access: ProjectsAccess = userProjects()): ProjectChoice[] {
  if (!registryAllowed(access.env)) return [];
  let registered: readonly KnownProject[];
  try {
    registered = new ProjectRegistry(access.file).list();
  } catch {
    return [];
  }
  const projects = current === undefined || registered.some((project) => project.path === current.path) ? registered : [current, ...registered];
  return projects.length < 2 ? [] : choicesAmong(projects, current?.path);
}

/** A project as a choice is offered: where it is, what it is named, and what it last left. */
export interface KnownProject extends NamedProjectFolder {
  readonly report?: string;
  readonly lastRun?: string;
  readonly live?: boolean;
  /** How its last command launched it, when the registry kept it. */
  readonly launch?: ProjectLaunch;
  /** Known from the store only, with the application its description gives. */
  readonly stored?: boolean;
  readonly application?: string;
  /** The stack it plays by default, as the store describes a project known from it only. */
  readonly defaultStack?: string;
  readonly front?: boolean;
}

/** The launch the registry kept for a project folder, if it kept one. */
export function registeredLaunchOf(registered: readonly KnownProject[], projectPath: string): ProjectLaunch | undefined {
  return registered.find((project) => project.path === projectPath)?.launch;
}

/** The choices among `projects`, in their order, `currentPath` marked; a report gone from disk is none. */
export function choicesAmong(projects: readonly KnownProject[], currentPath: string | undefined): ProjectChoice[] {
  const addresses = addressesOf(projects);
  return projects.map((project) => ({
    id: addresses.get(project.path) ?? hashedProjectId(project),
    name: shownNameOf(project),
    path: project.path,
    ...(project.projectId === undefined ? {} : { projectId: project.projectId }),
    ...(project.shownName === undefined ? {} : { shownName: project.shownName }),
    ...(project.report !== undefined && fs.existsSync(project.report) ? { report: project.report } : {}),
    ...(project.lastRun !== undefined ? { lastRun: project.lastRun } : {}),
    ...(project.live === true ? { live: true } : {}),
    ...(project.front === true ? { front: true as const } : {}),
    ...(project.stored === true ? { stored: true, ...(project.application !== undefined ? { application: project.application } : {}) } : declarationsOf(project.path)),
    current: project.path === currentPath,
  }));
}

/** What the project declares in its own file, read anew at each listing: its application, its repository. */
function declarationsOf(projectPath: string): { application?: string } & HubDeclaration {
  const application = projectApplication(projectPath);
  return { ...(application !== undefined ? { application } : {}), ...projectHubDeclaration(projectPath) };
}

/**
 * Each folder's address: the id of its project, followed by a short hash of the folder when several hold that project.
 */
function addressesOf(projects: readonly NamedProjectFolder[]): Map<string, string> {
  const folders = new Map<string, number>();
  for (const project of projects) folders.set(projectIdOf(project), (folders.get(projectIdOf(project)) ?? 0) + 1);
  return new Map(projects.map((project) => [project.path, (folders.get(projectIdOf(project)) ?? 0) > 1 ? hashedProjectId(project) : projectIdOf(project)]));
}

/** The address that names a folder whether its project has other clones or not: a link written with it never turns ambiguous. */
export function hashedProjectId(project: NamedProjectFolder): string {
  return `${projectIdOf(project)}-${createHash('sha256').update(project.path).digest('hex').slice(0, 6)}`;
}

/**
 * The project an address leads to. The bare id of a project with several clones, as a link kept from before the second
 * one carries it, leads to the clone played last.
 */
export function choiceAt(address: string, choices: readonly ProjectChoice[]): ProjectChoice | undefined {
  return choices.find((choice) => choice.id === address || hashedProjectId(choice) === address) ?? playedLast(choices.filter((choice) => projectIdOf(choice) === address));
}

export function playedLast<Clone extends { readonly lastRun?: string }>(clones: readonly Clone[]): Clone | undefined {
  return clones.reduce<Clone | undefined>((last, clone) => (last === undefined || (clone.lastRun ?? '') > (last.lastRun ?? '') ? clone : last), undefined);
}
