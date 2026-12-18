import { createHash } from 'node:crypto';
import fs from 'node:fs';
import type { ProjectLaunch } from '../project-launch';
import { storeIdOf } from '../../history/project-store';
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

interface NamedProject {
  readonly path: string;
  readonly name: string;
}

/**
 * The projects the report of `current` offers, the most recently used first, `current` among them even before
 * its first record. None when the registry is turned off or holds only this project: a menu of one would lie
 * about the interaction.
 */
export function projectChoices(current: NamedProject | undefined, access: ProjectsAccess = userProjects()): ProjectChoice[] {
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
export interface KnownProject extends NamedProject {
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
  const ids = projectIds(projects);
  return projects.map((project) => ({
    id: ids.get(project.path) ?? hashedProjectId(project),
    name: project.name,
    path: project.path,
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

/** Each project's id: its name made safe for a URL, followed by a short hash of its path only when the name is shared. */
export function projectIds(projects: readonly NamedProject[]): Map<string, string> {
  const bySlug = new Map<string, number>();
  for (const project of projects) bySlug.set(urlSlug(project.name), (bySlug.get(urlSlug(project.name)) ?? 0) + 1);
  return new Map(
    projects.map((project) => [project.path, (bySlug.get(urlSlug(project.name)) ?? 0) > 1 ? hashedProjectId(project) : urlSlug(project.name)]),
  );
}

/** The id that names a project whether its name is shared or not: a link written with it never turns ambiguous. */
export function hashedProjectId(project: NamedProject): string {
  return `${urlSlug(project.name)}-${createHash('sha256').update(project.path).digest('hex').slice(0, 6)}`;
}

// A project's id in a URL and in a store is one: the same project, the same address.
const urlSlug = storeIdOf;
