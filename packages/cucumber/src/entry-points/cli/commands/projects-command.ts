import type { OptionSpecification } from '../command-line/command-line';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { MessageKey, Translate } from '../../../i18n';
import type { ProjectRegistry, RegisteredProject } from '../../../workspace/registry/project-registry';
import { localDateTime } from '../../../workspace/registry/local-date-time';
import { NO_REGISTRY_VARIABLE } from '../../../workspace/registry/registration';
import { storeIdOf } from '../../../workspace/history/project-store';

export const PROJECTS_SPECIFICATION: OptionSpecification = { flags: [], values: [] };

interface ProjectsConsole {
  readonly out: (line: string) => void;
  readonly err: (line: string) => void;
}

export interface ProjectsDependencies {
  readonly registry: ProjectRegistry;
  readonly registryFile: string;
  readonly open: (target: string) => void;
  readonly translate: Translate<MessageKey>;
  /** The report of a project's run of reference; without it, the file its last run wrote is opened. */
  readonly reportOf?: (project: RegisteredProject) => string | undefined;
  /** When a project's run of reference was played; without it, the date of the last run the registry saw. */
  readonly referenceDateOf?: (project: RegisteredProject) => Date | undefined;
}

/** `semantic-cucumber projects [open|forget <number|name>]`: the user's projects, the last report of one, or one taken out. */
export function runProjects(argv: readonly string[], console: ProjectsConsole, dependencies: ProjectsDependencies): number {
  const [action, target] = argv;
  if (action === undefined) return listProjects(console, dependencies);
  if (action === 'open' && target !== undefined) return openReport(target, console, dependencies);
  if (action === 'forget' && target !== undefined) return forgetProject(target, console, dependencies);
  console.err(dependencies.translate('projects.usage'));
  return 1;
}

function listProjects(console: ProjectsConsole, { registry, registryFile, translate, referenceDateOf }: ProjectsDependencies): number {
  const projects = registry.list();
  const where = translate('projects.where', { file: registryFile, variable: NO_REGISTRY_VARIABLE });
  if (projects.length === 0) {
    console.out(`${translate('projects.none')}\n${where}`);
    return 0;
  }
  const items = projects.map((project, index) => {
    const lastRun = referenceDateOf?.(project)?.toISOString() ?? project.lastRun;
    return translate('projects.item', {
      number: index + 1,
      name: project.name,
      path: project.path,
      run: lastRun === undefined ? translate('projects.noRun') : translate('projects.lastRun', { date: localDateTime(lastRun) }),
    });
  });
  console.out([translate('projects.title'), ...items, '', translate('projects.howToOpen'), translate('projects.howToForget'), where].join('\n'));
  return 0;
}

function openReport(target: string, console: ProjectsConsole, { registry, open, translate, reportOf }: ProjectsDependencies): number {
  const project = projectNamed(target, registry.list(), console, translate);
  if (project === undefined) return 1;
  const reference = reportOf?.(project);
  if (reference !== undefined) {
    const file = path.join(os.tmpdir(), 'semantic-cucumber', `${storeIdOf(project.name)}.html`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, reference);
    console.out(translate('projects.opened', { name: project.name, file }));
    open(pathToFileURL(file).href);
    return 0;
  }
  if (project.report === undefined || !fs.existsSync(project.report)) {
    console.err(translate('projects.noReport', { name: project.name, path: project.path }));
    return 1;
  }
  console.out(translate('projects.opened', { name: project.name, file: project.report }));
  open(pathToFileURL(project.report).href);
  return 0;
}

function forgetProject(target: string, console: ProjectsConsole, { registry, translate }: ProjectsDependencies): number {
  const project = projectNamed(target, registry.list(), console, translate);
  if (project === undefined) return 1;
  registry.forget(project.path);
  console.out(translate('projects.forgotten', { name: project.name, path: project.path }));
  return 0;
}

/** The project a number or a name designates in the list; none, said, when it is unknown or the name is shared. */
function projectNamed(target: string, projects: readonly RegisteredProject[], console: ProjectsConsole, translate: Translate<MessageKey>): RegisteredProject | undefined {
  const byNumber = /^\d+$/.test(target) ? projects[Number(target) - 1] : undefined;
  const named = projects.flatMap((project, index) => (project.name === target ? [{ project, number: index + 1 }] : []));
  if (byNumber === undefined && named.length > 1) {
    console.err(translate('projects.ambiguous', { name: target, numbers: named.map(({ number }) => number).join(', ') }));
    return undefined;
  }
  const project = byNumber ?? named[0]?.project;
  if (project === undefined) console.err(translate('projects.unknown', { target }));
  return project;
}
