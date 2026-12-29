import { describedFailure } from '../described-failure';
import { EXIT_CODE, exitCodeOfRefusal, leftAMenu, type ExitCode } from '../exit-code';
import fs from 'node:fs';
import path from 'node:path';
import type { MessageKey, Translate } from '../../../i18n';
import { RefusedInput } from '../../../support/failures/refused-input';
import { AmbiguousSemanticsError, readSemanticsLayout } from '../../../authoring/templates/layout';
import { ActorDeclaredError, applyPlan, FileExistsError, planGeneration, type FileWrite, type GenerationPlan } from '../../../authoring/planning/plan';
import { MountPathError, refuseNoPath } from '../../../authoring/planning/mount-path';
import { MountPointsFileError, planMountPaths } from './mount-paths-file';
import { systemNameOf } from '../../../authoring/planning/naming';
import { completeRequest, ExclusiveArgumentsError, InvalidArgumentError, MenusUnavailableError, MissingArgumentError, MissingOneOfError, PageRouteError, PageScopeError, type Prompter } from './questions';
import { GENERATOR_KINDS, type GeneratorKind, type PartialRequest } from '../../../authoring/planning/request';
import { shownPath } from '../../../configuration/project/shown-path';
import { SEMANTIC_TYPES_FILE } from '../../../analysis/sources/generated-types-file';
import { withPlannedSemanticTypes, withSemanticTypes } from './detection/semantic-types';
import { suiteGapsOf } from './detection/suite-gaps';
import { installedDrivers, storeShownBy } from './detection/system-detection';
import { generateUseCase } from './use-case/generate-use-case';
import { NoContentPageError, RouteOnScreenError, UseCaseNameTakenError, type GivenUseCase } from './use-case/use-case-questions';
import { readCheckedCommandLine, type CommandLine } from '../command-line/command-line';
import { GENERATE_SPECIFICATIONS } from './generate-options';

const INIT_FILE = 'init.ts';

export interface GenerateConsole {
  readonly out: (line: string) => void;
  readonly err: (line: string) => void;
}

export interface GenerateDependencies {
  readonly translate: Translate<MessageKey>;
  /** The terminal's questions, or none outside a terminal: a missing value is then refused. */
  readonly prompter?: () => Promise<Prompter>;
  readonly cwd: string;
}

const GENERATE_VALUE_FLAGS = [
  '--family', '--domain', '--db', '--route', '--infra', '--base-url', '--store', '--root',
  '--description', '--name', '--message', '--new-message', '--page', '--access', '--kind', '--role', '--mount-path', '--scope',
] as const;

const USE_CASE_KINDS = ['use-case', 'usecase'];

/** `semantic-cucumber generate <use-case|actor|system|table|page> [name] [--flags]`. */
export async function runGenerate(argv: readonly string[], console: GenerateConsole, dependencies: GenerateDependencies): Promise<ExitCode> {
  const { translate } = dependencies;
  const [kind, ...rest] = argv;
  if (kind === undefined) {
    console.out(translate('generate.usage'));
    return 0;
  }
  if (!isGeneratorKind(kind) && !USE_CASE_KINDS.includes(kind)) {
    // A kind given and unknown is named: the usage alone left the reader looking for what was wrong.
    console.err(translate('generate.unknownKind', { kind, kinds: [USE_CASE_KINDS[0], ...GENERATOR_KINDS].join(', ') }));
    return EXIT_CODE.refused;
  }

  const flags = flagsOf(readCheckedCommandLine(rest, GENERATE_SPECIFICATIONS[isGeneratorKind(kind) ? kind : 'use-case']));
  const root = path.resolve(dependencies.cwd, flags.values['--root'] ?? '.');
  try {
    const prompter = dependencies.prompter === undefined ? undefined : await dependencies.prompter();
    if (!isGeneratorKind(kind)) {
      const generated = await generateUseCase(givenUseCase(flags), root, dependencies.cwd, translate, prompter, flags.dryRun);
      console.out(`${describePlan(generated.plan, dependencies.cwd, flags.dryRun, translate)}\n\n${generated.nextSteps}`);
      return 0;
    }
    const { plan, renamedSystem } = await generateDeclaration(withShownStore(partialRequest(kind, flags), dependencies.cwd), { root, cwd: dependencies.cwd, mountPath: flags.values['--mount-path'] }, translate, prompter, flags.dryRun);
    console.out(describePlan(plan, dependencies.cwd, flags.dryRun, translate));
    if (renamedSystem !== undefined) console.out(translate('generate.systemNamed', { name: renamedSystem }));
    for (const gap of suiteGapsOf(kind, initSourceAfter(plan, root))) console.out(translate(`generate.gap.${gap}`));
    const credentials = credentialsNextStep(kind, plan, dependencies.cwd, translate);
    if (credentials !== undefined) console.out(credentials);
    return 0;
  } catch (error) {
    const message = describeError(error, translate, dependencies.cwd);
    if (message === undefined) throw error;
    console.err(message);
    return exitCodeOfRefusal(error);
  }
}

// An actor class written empty presents nothing: its acts count as made without credentials, which only a run would show.
function credentialsNextStep(kind: string, plan: GenerationPlan, cwd: string, translate: Translate<MessageKey>): string | undefined {
  if (kind !== 'actor') return undefined;
  const actorFile = plan.writes.find((write) => write.created && write.file.endsWith('.actor.ts'));
  return actorFile === undefined ? undefined : translate('generate.actor.next.credentials', { file: path.relative(cwd, actorFile.file) });
}

interface GeneratedDeclaration {
  readonly plan: GenerationPlan;
  readonly renamedSystem?: string;
}

/** One declaration, completed by questions when a prompter is there, then written unless dry. */
async function generateDeclaration(
  partial: PartialRequest,
  { root, cwd, mountPath }: { readonly root: string; readonly cwd: string; readonly mountPath: string | undefined },
  translate: Translate<MessageKey>,
  prompter: Prompter | undefined,
  dryRun = false,
): Promise<GeneratedDeclaration> {
  if (partial.kind === 'system' && mountPath !== undefined) refuseNoPath(systemNameOf(partial.name ?? 'catalog'), mountPath);
  const layout = readSemanticsLayout(root);
  const request = await completeRequest(partial, layout, translate, prompter);
  const systemName = request.kind === 'system' ? systemNameOf(request.name) : undefined;
  const plan = withConfiguration(planGeneration(request, layout), systemName !== undefined && mountPath !== undefined ? planMountPaths(cwd, { [systemName]: mountPath }) : undefined);
  const renamedSystem = request.kind === 'system' && systemName !== request.name ? systemName : undefined;
  if (dryRun) return { plan: withPlannedSemanticTypes(plan, layout.initFile), renamedSystem };
  applyPlan(plan);
  return { plan: withSemanticTypes(plan, readSemanticsLayout(root).initFile), renamedSystem };
}

// semantic-cucumber.json lies where check and the run are launched from, not under the suite's root.
function withConfiguration(plan: GenerationPlan, configuration: FileWrite | undefined): GenerationPlan {
  return configuration === undefined ? plan : { ...plan, writes: [...plan.writes, configuration] };
}

function withShownStore(partial: PartialRequest, projectRoot: string): PartialRequest {
  if (partial.kind !== 'table' || partial.store !== undefined) return partial;
  const store = storeShownBy(installedDrivers(projectRoot));
  return store === undefined ? partial : { ...partial, store };
}

// A dry run writes nothing: the init.ts it would write is read from the plan.
function initSourceAfter(plan: GenerationPlan, root: string): string | undefined {
  const planned = plan.writes.find((write) => path.basename(write.file) === INIT_FILE);
  if (planned !== undefined) return planned.content;
  const initFile = readSemanticsLayout(root).initFile;
  return initFile === undefined ? undefined : fs.readFileSync(initFile, 'utf8');
}

function isGeneratorKind(value: string | undefined): value is GeneratorKind {
  return GENERATOR_KINDS.includes(value as GeneratorKind);
}

type ValueFlag = (typeof GENERATE_VALUE_FLAGS)[number];

interface Flags {
  readonly positional: readonly string[];
  /** The last value of each flag. */
  readonly values: Partial<Record<ValueFlag, string>>;
  readonly withBehaviour?: boolean;
  readonly wholeScreen?: boolean;
  readonly dryRun: boolean;
}

function flagsOf(line: CommandLine): Flags {
  const values: Partial<Record<ValueFlag, string>> = {};
  for (const flag of GENERATE_VALUE_FLAGS) {
    const given = line.values(flag);
    if (given.length > 0) values[flag] = given.at(-1)!;
  }
  return {
    positional: line.positionals,
    values,
    ...(line.has('--with-behaviour') ? { withBehaviour: true } : {}),
    ...(line.has('--whole-screen') ? { wholeScreen: true } : {}),
    dryRun: line.has('--dry-run'),
  };
}

function partialRequest(kind: GeneratorKind, flags: Flags): PartialRequest {
  const value = (flag: (typeof GENERATE_VALUE_FLAGS)[number]) => flags.values[flag];
  const given = {
    kind,
    name: flags.positional.join(' ') || undefined,
    family: value('--family'),
    withBehaviour: flags.withBehaviour,
    domain: value('--domain'),
    view: value('--db'),
    route: value('--route'),
    scope: value('--scope'),
    wholeScreen: flags.wholeScreen,
    access: value('--access'),
    infra: value('--infra'),
    baseUrl: value('--base-url'),
    store: value('--store'),
    actorKind: value('--kind'),
    role: value('--role'),
  };
  return Object.fromEntries(Object.entries(given).filter(([, entry]) => entry !== undefined)) as unknown as PartialRequest;
}

function givenUseCase(flags: Flags): GivenUseCase {
  const value = (flag: ValueFlag) => flags.values[flag];
  const given = {
    description: value('--description'),
    name: value('--name'),
    domain: value('--domain'),
    route: value('--route'),
    event: value('--message'),
    newEvent: value('--new-message'),
    page: value('--page'),
    access: value('--access'),
    infra: value('--infra'),
    baseUrl: value('--base-url'),
  };
  return Object.fromEntries(Object.entries(given).filter(([, entry]) => entry !== undefined)) as GivenUseCase;
}

export function describePlan(plan: GenerationPlan, root: string, dryRun: boolean, translate: Translate<MessageKey>): string {
  const relative = (file: string) => path.relative(root, file) || file;
  const lines: string[] = [];
  for (const write of plan.writes) {
    const key: MessageKey = write.created
      ? dryRun ? 'generate.wouldCreate' : 'generate.created'
      : dryRun ? 'generate.wouldUpdate' : 'generate.updated';
    lines.push(translate(key, { file: relative(write.file) }));
    if (!dryRun || path.basename(write.file) === SEMANTIC_TYPES_FILE) continue;
    // What the real run would write, read before it is: a created file whole, an updated one by its added lines.
    if (write.created) lines.push(...write.content.trimEnd().split('\n').map((line) => (line === '' ? '' : `    ${line}`)));
    else lines.push(...addedLines(fs.existsSync(write.file) ? fs.readFileSync(write.file, 'utf8') : '', write.content).map((line) => `  + ${line}`));
  }
  for (const step of plan.manual) {
    lines.push('', translate('generate.manual', { file: relative(step.file) }), ...step.lines.map((line) => `  ${line}`));
  }
  if (lines.length === 0) lines.push(translate('generate.nothing'));
  return lines.join('\n');
}

/** The lines `next` has that `current` does not, each counted once per time it is missing; blank lines left out. */
function addedLines(current: string, next: string): string[] {
  const remaining = new Map<string, number>();
  for (const line of current.split('\n')) remaining.set(line.trim(), (remaining.get(line.trim()) ?? 0) + 1);
  const added: string[] = [];
  for (const line of next.split('\n')) {
    const trimmed = line.trim();
    const left = remaining.get(trimmed) ?? 0;
    if (left > 0) remaining.set(trimmed, left - 1);
    else if (trimmed !== '') added.push(trimmed);
  }
  return added;
}

export function describeError(error: unknown, translate: Translate<MessageKey>, projectRoot?: string): string | undefined {
  // Ctrl-C in a menu: what was already written stays, and the person knows it.
  if (leftAMenu(error)) return translate('generate.cancelled');
  if (error instanceof MenusUnavailableError) {
    // An undeclared copy, left by a copy tool, never had its dependencies installed: npm install would remove it.
    return translate(projectRoot === undefined || declaresLibrary(projectRoot) ? 'generate.menusUnavailable' : 'generate.menusUnavailable.undeclared');
  }
  if (error instanceof RefusedInput) return describedFailure(error, translate) ?? error.message;
  if (error instanceof MissingArgumentError) {
    return `${translate('generate.missing', { argument: error.argument })}\n\n${translate('generate.usage')}`;
  }
  if (error instanceof MissingOneOfError) return `${translate('generate.missingOneOf', { first: error.first, second: error.second })}\n\n${translate('generate.usage')}`;
  if (error instanceof ExclusiveArgumentsError) return translate('generate.exclusive', { first: error.first, second: error.second });
  if (error instanceof InvalidArgumentError) {
    return translate('generate.invalid', { argument: error.argument, value: error.value, allowed: error.allowed.join(', ') });
  }
  if (error instanceof PageRouteError) {
    if (error.corrected === undefined) return translate('generate.pageRoute.noPath', { route: error.route });
    return translate(error.declaresAQuery ? 'generate.pageRoute.query' : 'generate.pageRoute', { route: error.route, corrected: error.corrected });
  }
  if (error instanceof PageScopeError) return translate('generate.pageScope', { selector: error.selector, syntax: error.syntax });
  if (error instanceof RouteOnScreenError) return translate('generate.useCase.routeOnScreen');
  if (error instanceof NoContentPageError) return translate('generate.useCase.noContentPage');
  if (error instanceof UseCaseNameTakenError) return translate('generate.useCase.nameTaken', { name: error.useCase, file: error.file });
  if (error instanceof FileExistsError) return translate('generate.exists', { file: shownPath(error.file) });
  if (error instanceof ActorDeclaredError) return translate('generate.actorDeclared', { actor: error.actor, file: projectRoot === undefined ? shownPath(error.file) : path.relative(projectRoot, error.file) });
  if (error instanceof MountPointsFileError) return translate(`mountPath.file.${error.problem.kind}`, { file: path.basename(error.file), ...error.problem });
  if (error instanceof MountPathError) return translate(`mountPath.${error.problem.kind}`, { api: error.api, path: error.path, ...error.problem });
  if (error instanceof AmbiguousSemanticsError) return translate('generate.ambiguous', { folders: error.candidates.join('\n  ') });
  return undefined;
}

const LIBRARY_PACKAGE = '@semantic-cucumber/cucumber';

function declaresLibrary(projectRoot: string): boolean {
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8')) as Record<string, Record<string, string> | undefined>;
    return ['dependencies', 'devDependencies', 'optionalDependencies'].some((field) => manifest[field]?.[LIBRARY_PACKAGE] !== undefined);
  } catch {
    return false;
  }
}
