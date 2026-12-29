import { EXIT_CODE, type ExitCode } from '../exit-code';
import type { OptionSpecification } from '../command-line/command-line';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { MessageKey, Translate } from '../../../i18n';
import type { ProjectRegistry, RegisteredProject } from '../../../workspace/registry/project-registry';
import { localDateTime } from '../../../workspace/registry/local-date-time';
import { NO_REGISTRY_VARIABLE } from '../../../workspace/registry/registration';
import { hashedProjectId } from '../../../workspace/registry/applications/project-choices';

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
export function runProjects(argv: readonly string[], console: ProjectsConsole, dependencies: ProjectsDependencies): ExitCode {
  const [action, target] = argv;
  if (dependencies.registry.isNewer()) {
    console.err(dependencies.translate('projects.registryNotRead'));
    return EXIT_CODE.refused;
  }
  if (action === undefined) return listProjects(console, dependencies);
  if (action === 'open' && target !== undefined) return openReport(target, console, dependencies);
  if (action === 'forget' && target !== undefined) return forgetProject(target, console, dependencies);
  console.err(dependencies.translate('projects.usage'));
  return EXIT_CODE.refused;
}

function listProjects(console: ProjectsConsole, dependencies: ProjectsDependencies): ExitCode {
  const { registry, registryFile, translate } = dependencies;
  const projects = numberedProjects(registry);
  const where = translate('projects.where', { file: registryFile, variable: NO_REGISTRY_VARIABLE });
  if (projects.length === 0) {
    console.out(`${translate('projects.none')}\n${where}`);
    return 0;
  }
  const items = projects.map(({ name, clones }) => {
    const numbered = clones.map((clone) => ({ number: clone.number, path: clone.path, run: lastRunSaid(clone, dependencies) }));
    if (numbered.length === 1) return translate('projects.item', { name, ...numbered[0]! });
    return [translate('projects.clones', { name, count: numbered.length }), ...numbered.map((clone) => translate('projects.clone', clone))].join('\n');
  });
  console.out([translate('projects.title'), ...items, '', translate('projects.howToOpen'), translate('projects.howToForget'), where].join('\n'));
  return 0;
}

function lastRunSaid(clone: RegisteredProject, { translate, referenceDateOf }: ProjectsDependencies): string {
  const lastRun = referenceDateOf?.(clone)?.toISOString() ?? clone.lastRun;
  const run = lastRun === undefined ? translate('projects.noRun') : translate('projects.lastRun', { date: localDateTime(lastRun) });
  return fs.existsSync(clone.path) ? run : translate('projects.runWithoutFolder', { run });
}

interface NumberedClone extends RegisteredProject {
  readonly number: number;
  readonly shownName: string;
}

function numberedProjects(registry: ProjectRegistry): { readonly name: string; readonly clones: readonly NumberedClone[] }[] {
  let number = 0;
  return registry.byProject().map(({ name, clones }) => ({ name, clones: clones.map((clone) => ({ ...clone, shownName: name, number: (number += 1) })) }));
}

function numberedClones(registry: ProjectRegistry): NumberedClone[] {
  return numberedProjects(registry).flatMap(({ clones }) => clones);
}

function openReport(target: string, console: ProjectsConsole, { registry, open, translate, reportOf }: ProjectsDependencies): ExitCode {
  const clones = numberedClones(registry);
  const inPlace = clones.filter(({ path: folder }) => fs.existsSync(folder));
  // A folder that is there is the one meant, before a namesake whose folder is missing.
  const project = cloneNamed(target, clones, inPlace.some((clone) => isNamed(clone, target)) ? inPlace : clones, console, translate);
  if (project === undefined) return EXIT_CODE.refused;
  const reference = reportOf?.(project);
  if (reference !== undefined) {
    const file = path.join(os.tmpdir(), 'semantic-cucumber', `${hashedProjectId(project)}.html`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, reference);
    console.out(translate('projects.opened', { name: project.shownName, file }));
    open(pathToFileURL(file).href);
    return 0;
  }
  if (project.report === undefined || !fs.existsSync(project.report)) {
    console.err(translate(fs.existsSync(project.path) ? 'projects.noReport' : 'projects.folderNotFound', { name: project.shownName, path: project.path, number: project.number }));
    return EXIT_CODE.refused;
  }
  console.out(translate('projects.opened', { name: project.shownName, file: project.report }));
  open(pathToFileURL(project.report).href);
  return 0;
}

function forgetProject(target: string, console: ProjectsConsole, { registry, translate }: ProjectsDependencies): ExitCode {
  const clones = numberedClones(registry);
  const project = cloneNamed(target, clones, clones, console, translate);
  if (project === undefined) return EXIT_CODE.refused;
  registry.forget(project.path);
  console.out(translate('projects.forgotten', { name: project.shownName, path: project.path }));
  return 0;
}

function isNamed(clone: NumberedClone, name: string): boolean {
  return clone.shownName === name || clone.name === name;
}

/** The clone a number of the list designates, or a name among `meant`; none, said, when it is unknown or the name is shared. */
function cloneNamed(target: string, clones: readonly NumberedClone[], meant: readonly NumberedClone[], console: ProjectsConsole, translate: Translate<MessageKey>): NumberedClone | undefined {
  const byNumber = clones.find(({ number }) => String(number) === target);
  if (byNumber !== undefined) return byNumber;
  const named = meant.filter((clone) => isNamed(clone, target));
  if (named.length > 1) {
    console.err(translate('projects.ambiguous', { name: target, numbers: named.map(({ number }) => number).join(', ') }));
    return undefined;
  }
  if (named[0] === undefined) console.err(translate('projects.unknown', { target }));
  return named[0];
}
