import { CONFIGURATION_FILE } from '../../../../configuration/project/schema/configuration-file';
import { parsedJson } from '../../../../support/failures/refused-input';
import { EXIT_CODE, type ExitCode } from '../../exit-code';
import fs from 'node:fs';
import { refreshSemanticTypes, semanticTypesFileOf } from '../detection/semantic-types';
import path from 'node:path';
import type { MessageKey, Translate } from '../../../../i18n';
import { applyMigration, planMigration } from '../../codemod/migration';
import { indentOfTypeScriptIn } from '../../../../authoring/source/source-indent';
import type { GenerateConsole } from '../command';
import { readSemanticsLayout } from '../../../../authoring/templates/layout';
import type { Prompter } from '../questions';
import { detectTestRoots, suiteRootOfGiven } from '../test-roots';
import { patchCucumberCommand, type CommandPatch } from './command-patch';
import { SEMANTICS_GLOB } from '../../../../configuration/project/semantics-glob';
import { describeCommandChange } from './command-change';
import { planConfigurations, type ConfigurationPlan, type ExistingWrite } from './configuration-writes';
import { proposeConnections, type ConnectionKind, type Connections, type SuiteVariable } from './connections';
import { CONNECTIONS_OF, existingInitSource } from './init-source';
import { describeUnwired, unwiredVariables } from './unwired-variables';
import { kebabCase } from '../../../../authoring/planning/naming';
import { configurationWithIdentity, identityEntry, identitySaid, settleIdentity, type IdentitySources, type ProjectIdentity } from '../project-identity';
import { detectedConnections } from './detected-connections';
import { askConnection } from './connection-question';
import type { CommandLine } from '../../command-line/command-line';
import { combined, ROOT } from '../../command-line/project-options';
import type { Exploration } from '../explorers/terminal-explorer';
import { installedDrivers, proposeSystems, secondProofs } from '../detection/system-detection';
import { SEMANTIC_SCRIPT, scriptPlaysEveryWay, semanticScriptOf } from './semantic-script';
import { detectExistingSuite, type CucumberCommand, type ExistingSuite, type SuiteKind } from './suite-detection';

export interface ExistingInitDependencies {
  readonly translate: Translate<MessageKey>;
  readonly cwd: string;
  /** In a terminal: the proposals are asked; outside, they are taken, and options override them. */
  readonly prompter?: Prompter;
  readonly knownBefore?: IdentitySources['knownBefore'];
  readonly drawId?: IdentitySources['drawId'];
}

/** A value `init --existing` needs and could neither detect nor ask: named by its option. */
export class MissingOptionError extends Error {
  constructor(
    readonly option: string,
    readonly reason: MessageKey,
    readonly params: Readonly<Record<string, string>> = {},
  ) {
    super(`Missing ${option}.`);
  }
}

/** A package the suite needs and does not declare: `init` writes nothing that would fail to load. */
export class MissingPackageError extends Error {
  constructor(readonly packageName: string) {
    super(`Missing package ${packageName}.`);
  }
}

/** What a suite needs beside `@semantic-cucumber/cucumber`: its infra, and for a front the browser client it builds. */
const INFRA_PACKAGES: Readonly<Record<SuiteKind, readonly string[]>> = {
  back: ['@semantic-cucumber/system'],
  front: ['@semantic-cucumber/system', '@semantic-cucumber/playwright'],
};

const OPTION_OF: Readonly<Record<ConnectionKind, string>> = {
  baseUrl: '--base-url',
  database: '--database-url',
  broker: '--broker-url',
  mock: '--mock-url',
  cache: '--cache-url',
};

export const INIT_SPECIFICATION = combined(ROOT, { flags: ['--existing', '--dry-run'], values: ['--name', '--tests', ...Object.values(OPTION_OF)] });

const REPORTS = 'reports';

/**
 * `semantic-cucumber init --existing`: hooks into a Cucumber suite that already runs. It says what it
 * found, writes `init.ts` from the variables the suite reads, makes the suite's own commands load
 * `semantics/` and write the report, adds a script for the migrated scenarios, and attaches the
 * steps. What already works is left as it is.
 */
export async function runInitExisting(line: CommandLine, console: GenerateConsole, dependencies: ExistingInitDependencies): Promise<ExitCode> {
  const { translate, prompter } = dependencies;
  const projectRoot = path.resolve(dependencies.cwd, line.value('--root') ?? '.');
  const chosen = await testsFolder(projectRoot, line, prompter, translate);
  const tests = suiteRootOfGiven(projectRoot, chosen);
  if (tests !== chosen) console.out(translate('existing.testsAboveFeatures', { given: chosen, root: tests }));
  const testsRoot = path.resolve(projectRoot, tests);

  const layout = readSemanticsLayout(testsRoot);
  if (layout.initFile !== undefined) {
    console.err(translate('wizard.alreadyStarted', { file: path.relative(projectRoot, layout.initFile) }));
    return EXIT_CODE.refused;
  }

  const suite = suiteFound(projectRoot, testsRoot, console, translate);
  const identity = await settleIdentity({ projectRoot, given: line.value('--name'), prompter, translate, knownBefore: dependencies.knownBefore, drawId: dependencies.drawId });
  const kinds = CONNECTIONS_OF[suite.kind];
  // What the suite's own variables say comes first; the systems its project shows fill what they do not.
  const detected = detectedConnections(proposeSystems(installedDrivers(projectRoot), secondProofs(projectRoot)), kebabCase(path.basename(projectRoot)) || 'app');
  const proposed = { ...detected.connections, ...proposeConnections(suite.variables, suite.dependencies) };
  const known = withoutRedeclared(suite.variables, detected.variables);
  const { connections, defaults } = await settleConnections(proposed, kinds, line, prompter, translate, known, suite.variables);
  const read = { ...suite, variables: withoutRedeclared(defaults, known) };
  const relativeTests = toPosix(path.relative(projectRoot, testsRoot)) || '.';
  const patch: CommandPatch = { semanticsGlob: `${relativeTests}/${SEMANTICS_GLOB}`, root: relativeTests, reports: REPORTS };
  const configurations = planConfigurations(projectRoot, suite.commands, patch.semanticsGlob);
  const unwired = describeUnwired(unwiredVariables(suite.variables, connections, kinds), translate);
  const writes = planWrites(projectRoot, identity, layout.semanticsDir, relativeTests, read, connections, suiteIndent(projectRoot, testsRoot), patch, configurations, unwired, translate);
  const typesFile = semanticTypesFileOf(path.join(layout.semanticsDir, 'init.ts'));

  const dryRun = line.has('--dry-run');
  const title: MessageKey = dryRun ? 'existing.writes.wouldWrite' : prompter !== undefined ? 'existing.writes.willWrite' : 'existing.writes.title';
  // Before writing, a created file is shown whole: approving `init.ts` unseen is approving a guess.
  const showsCreated = title !== 'existing.writes.title';
  const browsing = prompter !== undefined && !dryRun;
  if (browsing) await prompter.browse(explorationOf(writes, typesFile, projectRoot, translate(title), translate));
  else console.out(describeWrites(writes, typesFile, projectRoot, translate(title), showsCreated, translate));
  // Shown whole, init.ts already carries the warning as a comment: said again, it read twice. Browsed, it is
  // seen only if opened.
  if (unwired.length > 0 && (!showsCreated || browsing)) console.out(`${unwired.join('\n')}\n`);
  for (const file of configurations.notEdited) console.out(translate('existing.configurationNotEdited', { file, glob: patch.semanticsGlob }));
  // Silent, the run failed later on « No type named "customer" », the actor declared in an init.ts nothing loaded.
  if (suite.commands.length === 0) console.out(translate('existing.noCommand', { glob: patch.semanticsGlob }));
  if (dryRun) {
    const attachable = planMigration('attach', { root: projectRoot }).files.map((file) => file.file);
    console.out(describeFiles(translate('existing.dryRun', { count: attachable.length }), attachable));
    return 0;
  }
  if (prompter !== undefined && !(await prompter.confirm(translate('wizard.ask.write'), true))) {
    console.out(translate('wizard.nothingWritten'));
    return 0;
  }

  for (const write of writes) {
    fs.mkdirSync(path.dirname(write.file), { recursive: true });
    fs.writeFileSync(write.file, write.content);
  }
  const initWrite = writes.find((write) => path.basename(write.file) === 'init.ts');
  if (initWrite !== undefined) refreshSemanticTypes(initWrite.file);
  const attached = applyMigration('attach', { root: projectRoot }).files;
  if (attached.length > 0) console.out(describeFiles(translate('existing.attached', { count: attached.length }), attached.map((file) => file.file)));
  printNextSteps(suite.commands, configurations, identity, semanticScriptIn(projectRoot), console, translate);
  return 0;
}

function suiteFound(projectRoot: string, testsRoot: string, console: GenerateConsole, translate: Translate<MessageKey>): ExistingSuite {
  const suite = detectExistingSuite(projectRoot, testsRoot);
  console.out(describeSuite(suite, toPosix(path.relative(projectRoot, testsRoot)), translate));
  // A front suite without these would get an init.ts that cannot load.
  const missing = suite.kind === 'front' ? INFRA_PACKAGES.front.find((name) => !suite.dependencies.includes(name)) : undefined;
  if (missing !== undefined) throw new MissingPackageError(missing);
  return suite;
}

function printNextSteps(
  commands: readonly CucumberCommand[],
  configurations: ConfigurationPlan,
  identity: ProjectIdentity,
  semanticScript: string | undefined,
  console: GenerateConsole,
  translate: Translate<MessageKey>,
): void {
  console.out(translate('existing.done', { script: SEMANTIC_SCRIPT }));
  const said = identitySaid(identity, translate);
  if (said !== undefined) console.out(said);
  // Cucumber reads the configuration file on its own: a command typed by hand gets semantics/ but not the formatter.
  if (commands.some((command) => configurations.reportDestination(command) === undefined)) console.out(`\n${translate('existing.reportInCommands')}`);
  if (semanticScript !== undefined && !scriptPlaysEveryWay(semanticScript)) console.out(`\n${translate('existing.waysOnlyUnderRun', { script: SEMANTIC_SCRIPT })}`);
  // Hooking the essai's suite up brought out a latent race in a test it never touched.
  console.out(`\n${translate('existing.timing')}`);
}

/** The script of the migrated scenarios as package.json holds it once init wrote, the one already there included. */
function semanticScriptIn(projectRoot: string): string | undefined {
  const file = path.join(projectRoot, 'package.json');
  if (!fs.existsSync(file)) return undefined;
  return (parsedJson(fs.readFileSync(file, 'utf8'), file) as { scripts?: Record<string, string> }).scripts?.[SEMANTIC_SCRIPT];
}

/** `--tests`, or the only suite the `.feature` files show, or the one the person picks. */
async function testsFolder(projectRoot: string, line: CommandLine, prompter: Prompter | undefined, translate: Translate<MessageKey>): Promise<string> {
  const given = line.value('--tests');
  if (given !== undefined) return given;

  const detected = detectTestRoots(projectRoot);
  if (detected.length === 1) return detected[0]?.dir ?? '.';
  if (detected.length === 0) throw new MissingOptionError('--tests', 'existing.reason.noFeature');
  if (prompter === undefined) throw new MissingOptionError('--tests', 'existing.reason.severalSuites');

  return prompter.select(
    translate('wizard.ask.whichRoot'),
    detected.map((root) => ({ value: root.dir, name: translate('wizard.choice.root', { dir: root.dir, count: root.featureFiles }) })),
  );
}

/** Proposals, overridden by the options; in a terminal, each asked by a menu, its proposal first. */
async function settleConnections(
  proposed: Connections,
  kinds: readonly ConnectionKind[],
  line: CommandLine,
  prompter: Prompter | undefined,
  translate: Translate<MessageKey>,
  variables: readonly SuiteVariable[],
  suiteVariables: readonly SuiteVariable[],
): Promise<{ connections: Connections; defaults: SuiteVariable[] }> {
  const readBySuite = (name: string) => suiteVariables.some((variable) => variable.name === name);
  const settled: Partial<Record<ConnectionKind, string>> = {};
  const defaults: SuiteVariable[] = [];
  for (const kind of kinds) {
    const option = line.value(OPTION_OF[kind]);
    if (prompter === undefined || option !== undefined) {
      const given = option ?? proposed[kind];
      if (given !== undefined && given !== '' && given !== 'none') settled[kind] = given;
      continue;
    }
    const answer = await askConnection(kind, proposed[kind], variables, readBySuite, prompter, translate);
    if (answer.template !== undefined) settled[kind] = answer.template;
    if (answer.defaultOf !== undefined) defaults.push(answer.defaultOf);
  }
  if (settled.baseUrl === undefined) throw missingBaseUrl(suiteVariables);
  return { connections: settled, defaults };
}

function missingBaseUrl(suiteVariables: readonly SuiteVariable[]): MissingOptionError {
  const addresses = suiteVariables.map(({ name }) => name).filter((name) => /(_(URL|URI|HOST)|(SERVICE|SERVER|APP|API|APPLICATION|BASE)_ADDRESS)$/.test(name));
  return addresses.length === 0
    ? new MissingOptionError(OPTION_OF.baseUrl, 'existing.reason.noBaseUrl')
    : new MissingOptionError(OPTION_OF.baseUrl, 'existing.reason.noBaseUrlAmong', { variables: addresses.join(', ') });
}

/** The first list, then what the second adds under other names: a default typed in replaces the suite's own. */
function withoutRedeclared(first: readonly SuiteVariable[], second: readonly SuiteVariable[]): SuiteVariable[] {
  return [...first, ...second.filter((variable) => !first.some((known) => known.name === variable.name))];
}

function planWrites(
  projectRoot: string,
  identity: ProjectIdentity,
  semanticsDir: string,
  relativeTests: string,
  suite: ExistingSuite,
  connections: Connections,
  indent: string,
  patch: CommandPatch,
  configurations: ConfigurationPlan,
  unwired: readonly string[],
  translate: Translate<MessageKey>,
): ExistingWrite[] {
  return [
    { file: path.join(semanticsDir, 'init.ts'), content: existingInitSource(suite.kind, connections, suite.variables, indent, translate, unwired), changes: [] },
    ...configurationWrite(projectRoot, identity, relativeTests),
    ...configurations.writes,
    ...packageJsonWrite(projectRoot, suite.commands, patch, configurations),
    ...shellScriptWrites(projectRoot, suite.commands, patch, configurations),
  ];
}

/** The file whole when it is created, the one line added to it when the project already has its own. */
function configurationWrite(projectRoot: string, identity: ProjectIdentity, relativeTests: string): ExistingWrite[] {
  const content = configurationWithIdentity(projectRoot, identity, { root: relativeTests });
  if (content === undefined) return [];
  const file = path.join(projectRoot, CONFIGURATION_FILE);
  return [{ file, content, changes: fs.existsSync(file) ? [{ before: '', after: identityEntry(identity) }] : [] }];
}

/** The npm scripts patched in place, and the script that plays the migrated scenarios added. */
function packageJsonWrite(
  projectRoot: string,
  commands: readonly CucumberCommand[],
  patch: CommandPatch,
  configurations: ConfigurationPlan,
): ExistingWrite[] {
  const file = path.join(projectRoot, 'package.json');
  if (!fs.existsSync(file)) return [];
  const original = fs.readFileSync(file, 'utf8');
  const manifest = parsedJson(original, file) as { scripts?: Record<string, string> };
  const scripts = { ...manifest.scripts };
  const changes: { script: string; before: string; after: string }[] = [];

  for (const found of commands.filter((one) => one.file === 'package.json' && one.script !== undefined)) {
    const { script, command } = found;
    const patched = patchCucumberCommand(command, patchFor(found, patch, configurations), configurations.commandFlag(found), 'portable');
    if (patched === command) continue;
    scripts[script as string] = patched;
    changes.push({ script: script as string, before: command, after: patched });
  }
  if (scripts[SEMANTIC_SCRIPT] === undefined) {
    scripts[SEMANTIC_SCRIPT] = semanticScriptOf(commands, patch.reports);
    changes.push({ script: SEMANTIC_SCRIPT, before: '', after: scripts[SEMANTIC_SCRIPT] });
  }
  if (changes.length === 0) return [];

  const indent = /\n(\s+)"/.exec(original)?.[1] ?? '  ';
  const content = `${JSON.stringify({ ...manifest, scripts }, null, indent)}\n`;
  return [{ file, content, changes }];
}

function patchFor(command: CucumberCommand, patch: CommandPatch, configurations: ConfigurationPlan): CommandPatch {
  const reportDestination = configurations.reportDestination(command);
  return reportDestination === undefined ? patch : { ...patch, reportDestination };
}

function shellScriptWrites(
  projectRoot: string,
  commands: readonly CucumberCommand[],
  patch: CommandPatch,
  configurations: ConfigurationPlan,
): ExistingWrite[] {
  const byFile = new Map<string, CucumberCommand[]>();
  for (const command of commands.filter((one) => one.file !== 'package.json')) {
    byFile.set(command.file, [...(byFile.get(command.file) ?? []), command]);
  }

  return [...byFile.entries()].flatMap(([relative, lines]) => {
    const file = path.join(projectRoot, relative);
    let content = fs.readFileSync(file, 'utf8');
    const changes: { before: string; after: string }[] = [];
    for (const found of lines) {
      const { command } = found;
      const patched = patchCucumberCommand(command, patchFor(found, patch, configurations), configurations.commandFlag(found));
      if (patched === command) continue;
      content = content.replace(command, patched);
      changes.push({ before: command.trim(), after: patched.trim() });
    }
    return changes.length === 0 ? [] : [{ file, content, changes }];
  });
}

function describeSuite(suite: ExistingSuite, relativeTests: string, translate: Translate<MessageKey>): string {
  const places = suite.commands.map((command) => (command.script === undefined ? command.file : `npm run ${command.script}`));
  const commands = [...new Set(places)].map((place) => {
    const count = places.filter((other) => other === place).length;
    return `    ${place}${count > 1 ? ` (×${count})` : ''}`;
  });
  return [
    translate('existing.found.title', { dir: relativeTests || '.' }),
    `  ${translate('existing.found.features', { count: suite.featureFiles })}`,
    `  ${translate(`existing.found.kind.${suite.kind}`)}`,
    `  ${translate('existing.found.steps', { dir: suite.stepsDir ?? '—' })}`,
    `  ${translate('existing.found.loading', { loader: suite.loader ?? '—', module: suite.module === 'esm' ? 'ESM' : 'CommonJS' })}`,
    `  ${translate('existing.found.commands', { count: suite.commands.length })}`,
    ...commands,
    ...wrapped(`  ${translate('existing.found.variables')}`, suite.variables.map((variable) => variable.name)),
    '',
  ].join('\n');
}

// Past this, a line wraps in a common terminal.
const LINE_WIDTH = 110;

/** A list after its label, wrapped under its first item: eleven variables made one line of two hundred characters. */
function wrapped(label: string, items: readonly string[]): string[] {
  if (items.length === 0) return [`${label}—`];
  const indent = ' '.repeat(label.length);
  const lines: string[] = [];
  let current = label;
  items.forEach((item, index) => {
    const piece = index < items.length - 1 ? `${item},` : item;
    const fresh = current === label || current === indent;
    if (!fresh && current.length + 1 + piece.length > LINE_WIDTH) {
      lines.push(current);
      current = indent;
    }
    current += current === label || current === indent ? piece : ` ${piece}`;
  });
  lines.push(current);
  return lines;
}

/** Every file attached, or to be, named by its path: support files are attached too, not only steps. */
function describeFiles(title: string, relativeFiles: readonly string[]): string {
  return [title, ...relativeFiles.map((file) => `    ${toPosix(file)}`)].join('\n');
}

/** Each file as the explorer shows it: a created one whole, an edited one by its changed commands. */
function explorationOf(
  writes: readonly ExistingWrite[],
  typesFile: string,
  projectRoot: string,
  title: string,
  translate: Translate<MessageKey>,
): Exploration {
  const files = [
    ...writes.map((write) => ({
      path: toPosix(path.relative(projectRoot, write.file)),
      lines: write.changes.length === 0 ? write.content.trimEnd().split('\n') : changedCommands(write, translate),
    })),
    { path: toPosix(path.relative(projectRoot, typesFile)), lines: [translate('explorer.typesFile')] },
  ];
  return { title, files, hint: translate('explorer.hint'), summary: translate('explorer.summary', { title, count: files.length }) };
}

// Two commands of one script changed alike read as one change, counted.
function changedCommands(write: ExistingWrite, translate: Translate<MessageKey>): string[] {
  const described = write.changes.map((change) => changeSaid(change, translate));
  return [...new Set(described)].flatMap((change) => {
    const count = described.filter((other) => other === change).length;
    return [...(count > 1 ? [translate('existing.writes.commands', { count })] : []), ...change.split('\n'), ''];
  });
}

function changeSaid({ before, after, script, said }: ExistingWrite['changes'][number], translate: Translate<MessageKey>): string {
  const lines = describeCommandChange(before, after, script).join('\n');
  return said === undefined ? lines : `${lines}, ${translate(said)}`;
}

function describeWrites(
  writes: readonly ExistingWrite[],
  typesFile: string,
  projectRoot: string,
  title: string,
  showCreated: boolean,
  translate: Translate<MessageKey>,
): string {
  const lines = [title];
  for (const write of writes) {
    lines.push(`  ${toPosix(path.relative(projectRoot, write.file))}`);
    if (showCreated && write.changes.length === 0) lines.push('', ...write.content.trimEnd().split('\n').map((line) => (line === '' ? '' : `    ${line}`)), '');
    // Two commands of one script changed alike read as one change, counted.
    const described = write.changes.map((change) => changeSaid(change, translate));
    for (const change of new Set(described)) {
      const count = described.filter((other) => other === change).length;
      const indent = count > 1 ? '      ' : '    ';
      if (count > 1) lines.push(`    ${translate('existing.writes.commands', { count })}`);
      lines.push(...change.split('\n').map((line) => `${indent}${line}`));
    }
  }
  lines.push(`  ${translate('existing.writes.types', { file: toPosix(path.relative(projectRoot, typesFile)) })}`);
  return `${lines.join('\n')}\n`;
}

/**
 * The indentation of the suite's own TypeScript, so init.ts reads like its neighbours. The
 * package.json comes second only: a formatter often leaves it at two spaces whatever the code uses.
 */
function suiteIndent(projectRoot: string, testsRoot: string): string {
  return indentOfTypeScriptIn(testsRoot) ?? packageJsonIndent(projectRoot) ?? '  ';
}

function packageJsonIndent(projectRoot: string): string | undefined {
  try {
    return /\n( +|\t)"/.exec(fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8'))?.[1];
  } catch {
    return undefined;
  }
}

function toPosix(relative: string): string {
  return relative.split(path.sep).join('/');
}
