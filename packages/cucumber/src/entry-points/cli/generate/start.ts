import fs from 'node:fs';
import path from 'node:path';
import type { MessageKey, Translate } from '../../../i18n';
import { planMigration } from '../codemod/migration';
import { describeError, describePlan, type GenerateConsole } from './command';
import { readSemanticsLayout } from '../../../authoring/templates/layout';
import { kebabCase, systemNameOf } from '../../../authoring/planning/naming';
import { actorKey, applyPlan, declarationFile, planGeneration, type FileWrite, type GenerationPlan } from '../../../authoring/planning/plan';
import { withSemanticTypes } from './detection/semantic-types';
import { askPageAccess, askPageScope, type Prompter } from './questions';
import { refusalPage, refusalRouteProblem } from './refusal-pages';
import { declaresMountPath, mountPathProblem, normalizedMountPath } from '../../../authoring/planning/mount-path';
import { mountPointsDeclaredIn, MountPointsFileError, planMountPaths } from './mount-paths-file';
import { REFUSAL_PAGES } from '../../../vocabulary/page-access';
import { RUN_CONFIG_FILE } from '../../../model/sequence/sequence-diagnosis-reader';
import { ACTOR_KINDS, INFRA_KINDS, SQL_ENGINES, type ActorKind, type GenerationRequest, type InfraKind, type InitDatabase, type InitSetup, type PageScopeWritten } from '../../../authoring/planning/request';
import { installedDrivers, proposeSystems, secondProofs, suggestedInfra, type SystemProposal } from './detection/system-detection';
import { defaultBaseUrl, DOCUMENTS_INSTANCE, initConnections, initSource } from '../../../authoring/templates/templates';
import { INIT_SPECIFICATION, MissingOptionError, MissingPackageError, runInitExisting } from './existing/existing-init';
import { readCheckedCommandLine, type CommandLine } from '../command-line/command-line';
import { detectTestRoots } from './test-roots';

export interface InitDependencies {
  readonly translate: Translate<MessageKey>;
  /** Only in a terminal: starting a suite is a conversation, never a script. */
  readonly prompter?: () => Promise<Prompter>;
  readonly cwd: string;
}

/** What a back suite may use; the ones with a declaration per domain make the columns of the grid. */
const BACK_FAMILIES = ['mysql', 'postgres', 'mongo', 'kafka', 'rabbitmq', 'redis', 'http'] as const;
type BackFamily = (typeof BACK_FAMILIES)[number];
const FAMILIES_WITHOUT_COLUMN: readonly BackFamily[] = ['kafka', 'rabbitmq', 'redis'];

/** A column of the domain grid: one kind of declaration a domain may hold, several names per cell. */
type Column = 'mysql' | 'postgres' | 'mongo' | 'http' | 'page';

const CANDIDATE_TEST_ROOTS = ['test/integration', 'tests/integration', 'test', 'tests'];
const OTHER_FOLDER = '\u0000other';

/**
 * `semantic-cucumber init`: the map of a suite first (actors, kinds of systems, domains, without
 * detail), then a grid of names per domain, a recap, and only then the files, each by `generate`.
 */
export async function runInit(argv: readonly string[], console: GenerateConsole, dependencies: InitDependencies): Promise<number> {
  const { translate } = dependencies;
  const line = readCheckedCommandLine(argv, INIT_SPECIFICATION);
  const projectRoot = path.resolve(dependencies.cwd, line.value('--root') ?? '.');
  if (line.has('--existing')) return branchExistingSuite(line, console, dependencies);
  if (hasSuiteNotHookedUp(projectRoot)) {
    console.out(translate('existing.detected'));
    return branchExistingSuite(line, console, dependencies);
  }
  if (dependencies.prompter === undefined) {
    console.err(translate('wizard.interactiveOnly'));
    return 1;
  }

  try {
    const prompter = await dependencies.prompter();
    const testsRoot = path.resolve(projectRoot, await askTestsRoot(projectRoot, prompter, translate));
    const layout = readSemanticsLayout(testsRoot);
    if (layout.initFile !== undefined) {
      console.err(translate('wizard.alreadyStarted', { file: path.relative(projectRoot, layout.initFile) }));
      return 1;
    }

    const ask = new SuiteMap(prompter, translate, console, () => mountPointsDeclaredIn(projectRoot));
    // A blank line between blocks of a different nature: where and what, who, with what, which domains.
    const infra = await ask.infra(suggestedInfra(projectRoot));
    const baseUrl = await ask.baseUrl(infra);
    console.out('');
    const actors = await ask.actors();
    console.out('');
    const proposals = infra === 'back' ? proposeSystems(installedDrivers(projectRoot), secondProofs(projectRoot)) : [];
    const { setup, columns } = await ask.systems(infra, baseUrl, kebabCase(path.basename(projectRoot)) || 'app', proposals);
    console.out('');
    const domains = await ask.domains();
    const declarations = await ask.declarations(actors, domains, columns, setup);
    // Planned before the confirmation: a path the file refuses stops init before anything is written.
    const configuration = planMountPaths(projectRoot, ask.paths);

    console.out(`${recap(setup, declarations, ask.paths, domains, { semanticsDir: layout.semanticsDir, testsRoot }, translate)}\n`);
    if (!(await prompter.confirm(translate('wizard.ask.write'), true))) {
      console.out(translate('wizard.nothingWritten'));
      return 0;
    }

    const plans = writeSuite(layout.semanticsDir, testsRoot, setup, declarations);
    if (configuration !== undefined) applyPlan({ writes: [configuration], manual: [] });
    // A domain is a folder of features/: created here, the suite's first scenario has its place.
    for (const domain of domains) fs.mkdirSync(path.join(testsRoot, featureFolder(domain)), { recursive: true });
    console.out(summary(plans, testsRoot, translate));
    if (configuration !== undefined) console.out(describePlan({ writes: [configuration], manual: [] }, projectRoot, false, translate));
    console.out(nextSteps(setup, domains, path.relative(projectRoot, path.join(layout.semanticsDir, 'init.ts')), translate));
    return 0;
  } catch (error) {
    const message = describeError(error, translate, projectRoot);
    if (message === undefined) throw error;
    console.err(message);
    return 1;
  }
}

/**
 * Steps written for plain Cucumber, anywhere in the project: a suite to branch, never one to start beside it. Steps
 * that import Cucumber through a package of their own go unseen — `--existing` branches them.
 */
function hasSuiteNotHookedUp(projectRoot: string): boolean {
  return planMigration('attach', { root: projectRoot }).files.length > 0;
}

async function branchExistingSuite(line: CommandLine, console: GenerateConsole, dependencies: InitDependencies): Promise<number> {
  const { translate } = dependencies;
  try {
    const asked = dependencies.prompter === undefined ? undefined : await dependencies.prompter();
    return await runInitExisting(line, console, { translate, cwd: dependencies.cwd, ...(asked === undefined ? {} : { prompter: asked }) });
  } catch (error) {
    if (error instanceof MissingOptionError) {
      console.err(translate('existing.missing', { option: error.option, reason: translate(error.reason) }));
      return 1;
    }
    if (error instanceof MissingPackageError) {
      console.err(translate('existing.missingPackage', { package: error.packageName }));
      return 1;
    }
    const message = describeError(error, translate, dependencies.cwd);
    if (message === undefined) throw error;
    console.err(message);
    return 1;
  }
}

/** The questions of the map and of the grid. Named after what they draw: the map of the suite. */
class SuiteMap {
  readonly paths: Record<string, string> = {};
  private askedScope: PageScopeWritten | undefined;

  constructor(
    private readonly prompter: Prompter,
    private readonly translate: Translate<MessageKey>,
    private readonly console: GenerateConsole,
    // Read only once an API is named: a broken file must not stop a suite that does not need it.
    private readonly readDeclaredMountPoints: () => Readonly<Record<string, string>> = () => ({}),
  ) {}

  infra(suggested: InfraKind): Promise<InfraKind> {
    return this.prompter.select(
      this.translate('generate.ask.infra'),
      INFRA_KINDS.map((kind) => ({ value: kind, name: kind, description: this.translate(`generate.infra.${kind}` as MessageKey) })),
      suggested,
    );
  }

  async actors(): Promise<GenerationRequest[]> {
    const actors: GenerationRequest[] = [];
    for (let name = await this.name('wizard.ask.actor'); name !== ''; name = await this.name('wizard.ask.actor')) {
      // A second actor of that name would import its class twice: init.ts would compile no more.
      if (actors.some((declared) => declared.kind === 'actor' && actorKey(declared.name) === actorKey(name))) {
        this.console.err(this.translate('wizard.actorTaken', { actor: name }));
        continue;
      }
      const actorKind = await this.prompter.select<ActorKind>(
        this.translate('generate.ask.actorKind'),
        ACTOR_KINDS.map((kind) => ({ value: kind, name: kind, description: this.translate(`generate.kind.${kind}` as MessageKey) })),
      );
      actors.push({ kind: 'actor', name, actorKind });
    }
    return actors;
  }

  /** Where the service answers: every scenario reaches it there, and a default of the wrong port fails them all. */
  async baseUrl(infra: InfraKind): Promise<string> {
    const answer = (await this.prompter.input(this.translate('generate.ask.baseUrl'), defaultBaseUrl(infra))).trim();
    return answer === '' ? defaultBaseUrl(infra) : answer;
  }

  async systems(infra: InfraKind, baseUrl: string, project: string, proposals: readonly SystemProposal[]): Promise<{ setup: InitSetup; columns: Column[] }> {
    if (infra === 'front') {
      const api = await this.prompter.select<'interception' | 'mock' | 'none'>(this.translate('wizard.ask.frontApi'), [
        { value: 'interception', name: this.translate('wizard.choice.interception') },
        { value: 'mock', name: this.translate('wizard.choice.mockServer') },
        { value: 'none', name: this.translate('wizard.choice.noApi') },
      ]);
      return { setup: { infra, baseUrl, ...(api === 'none' ? {} : { api }) }, columns: api === 'none' ? ['page'] : ['page', 'http'] };
    }

    const families = await this.prompter.choose<BackFamily>(
      this.translate('wizard.ask.families'),
      BACK_FAMILIES.map((family) => this.familyChoice(family, proposals.find((proposal) => proposal.family === family))),
    );
    const setup: InitSetup = {
      infra,
      baseUrl,
      ...databasesOf(families, project),
      kafka: families.includes('kafka'),
      ...(families.includes('rabbitmq') ? { rabbitmq: true } : {}),
      ...(families.includes('redis') ? { redis: true } : {}),
      ...(families.includes('http') ? { api: 'mock' as const } : {}),
    };
    return { setup, columns: families.filter((family): family is Column & BackFamily => !FAMILIES_WITHOUT_COLUMN.includes(family)) };
  }

  /** A family, ticked when the project shows it, and why: the reader judges a proposal by its evidence. */
  private familyChoice(family: BackFamily, proposal: SystemProposal | undefined): { value: BackFamily; name: string; checked: boolean } {
    const label = this.translate(`wizard.family.${family}` as MessageKey);
    if (proposal === undefined) return { value: family, name: label, checked: false };
    const found =
      proposal.through.length === 0
        ? this.translate('wizard.found.dependency', { driver: proposal.driver })
        : this.translate('wizard.found.through', { driver: proposal.driver, through: proposal.through.join(' → ') });
    const reason = proposal.through.length === 0
      ? found
      : proposal.proofs.length > 0
        ? this.translate('wizard.found.confirmed', { found, proofs: proposal.proofs.slice(0, 2).join(', ') })
        : this.translate('wizard.found.unconfirmed', { found });
    return { value: family, name: `${label}   ${reason}`, checked: proposal.ticked };
  }

  async domains(): Promise<string[]> {
    // A domain is a folder, under features/ and under semantics/: named once here, both read the same name.
    return namesIn(await this.prompter.input(this.translate('wizard.ask.domains'))).map(kebabCase);
  }

  private async declared(column: Column, name: string, domain: string | undefined, columns: readonly Column[]): Promise<GenerationRequest> {
    if (column !== 'page') return declarationOf(column, name, domain, columns);
    const scope = await this.scopeOfPages();
    return { kind: 'page', name, route: `/${kebabCase(name)}`, scope, access: await askPageAccess(this.prompter, this.translate, name) };
  }

  // The pages of a front are most often shown in the same element: asked at the first page, written in each.
  private async scopeOfPages(): Promise<PageScopeWritten> {
    this.askedScope ??= await askPageScope(this.prompter, this.translate, this.translate('wizard.ask.pagesScope'));
    return this.askedScope;
  }

  async declarations(actors: readonly GenerationRequest[], domains: readonly string[], columns: readonly Column[], setup: InitSetup): Promise<GenerationRequest[]> {
    const grid = [...actors, ...(await this.grid(domains, columns))];
    if (setup.api !== undefined) await this.mountPaths(apisIn(grid), setup.api);
    return setup.infra === 'front' ? [...grid, ...(await this.refusalPages(grid))] : grid;
  }

  /** For each domain, a name or several per column; an empty cell declares nothing. */
  private async grid(domains: readonly string[], columns: readonly Column[]): Promise<GenerationRequest[]> {
    if (columns.length === 0) return [];
    this.console.out(this.translate(domains.length === 0 ? 'wizard.grid.hintNoDomain' : 'wizard.grid.hint'));
    const declarations: GenerationRequest[] = [];
    for (const domain of domains.length === 0 ? [undefined] : domains) {
      this.console.out(`\n  ${domain ?? this.translate('wizard.grid.transverse')}`);
      for (const column of columns) {
        const label = this.translate(`wizard.column.${column}` as MessageKey);
        for (const name of namesIn(await this.prompter.input(`    ${label}`))) declarations.push(await this.declared(column, name, domain, columns));
      }
    }
    return declarations;
  }

  // Asked against the file already there, so a conflict is fixed here rather than after the recap.
  private async mountPaths(apis: readonly string[], transport: NonNullable<InitSetup['api']>): Promise<void> {
    if (apis.length === 0) return;
    const declared = this.declaredMountPointsOrNone();
    if (declared === undefined) return;
    this.console.out(this.translate(`wizard.mountPath.intro.${transport}`));
    const address = this.translate(`wizard.mountPath.address.${transport}`);
    const width = Math.max(...apis.map((api) => api.length));
    for (const api of apis) await this.mountPath(api, `  ${api.padEnd(width)}   ${address}`, declared);
  }

  private declaredMountPointsOrNone(): Readonly<Record<string, string>> | undefined {
    try {
      return this.readDeclaredMountPoints();
    } catch (error) {
      if (!(error instanceof MountPointsFileError)) throw error;
      this.console.err(`${describeError(error, this.translate)}\n${this.translate('wizard.mountPath.notWritten')}`);
      return undefined;
    }
  }

  private async mountPath(api: string, question: string, declared: Readonly<Record<string, string>>): Promise<void> {
    for (;;) {
      const typed = await this.prompter.input(question);
      const normalized = normalizedMountPath(typed);
      const former = declared[api];
      if (normalized === '' || (former !== undefined && declaresMountPath(former, normalized))) return;
      const problem = former === undefined ? mountPathProblem(api, typed, { ...declared, ...this.paths }) : ({ kind: 'alreadyGiven', at: former } as const);
      if (problem === undefined) {
        this.paths[api] = normalized;
        return;
      }
      this.console.err(this.translate(`mountPath.${problem.kind}`, { api, path: problem.kind === 'notAPath' ? typed.trim() : normalized, ...problem }));
    }
  }

  private async refusalPages(declared: readonly GenerationRequest[]): Promise<GenerationRequest[]> {
    const pages: GenerationRequest[] = [];
    this.console.out('');
    for (const { name, role } of REFUSAL_PAGES) {
      for (let route = await this.name(`wizard.ask.refusalPage.${name}`); route !== ''; route = await this.name(`wizard.ask.refusalPage.${name}`)) {
        const problem = refusalRouteProblem(route, role, [...declared, ...pages]);
        if (problem === undefined) {
          pages.push(refusalPage(route, role, await this.scopeOfPages()));
          break;
        }
        this.console.err(this.translate(problem, { route }));
      }
    }
    return pages;
  }

  private async name(key: MessageKey): Promise<string> {
    return (await this.prompter.input(this.translate(key))).trim();
  }
}

/** The default SQL database first, a second engine and the document one named beside it. */
function databasesOf(families: readonly BackFamily[], project: string): { databases?: InitDatabase[] } {
  const engines = SQL_ENGINES.filter((engine) => families.includes(engine));
  const databases: InitDatabase[] = [
    ...engines.map((engine, index) => ({ store: 'sql' as const, name: project, engine, ...(index === 0 ? {} : { instance: engine }) })),
    ...(families.includes('mongo') ? [{ store: 'mongo' as const, name: project, ...(engines.length === 0 ? {} : { instance: DOCUMENTS_INSTANCE }) }] : []),
  ];
  return databases.length === 0 ? {} : { databases };
}

/** Several names in one cell, separated by commas or semicolons: a name may hold spaces (task detail). */
function namesIn(answer: string): string[] {
  return answer
    .split(/[,;]/)
    .map((name) => name.trim())
    .filter((name) => name !== '');
}

function apisIn(declarations: readonly GenerationRequest[]): string[] {
  return [...new Set(declarations.flatMap((declaration) => (declaration.kind === 'system' ? [systemNameOf(declaration.name)] : [])))];
}

function mocksAddress(setup: InitSetup, translate: Translate<MessageKey>): string {
  return setup.api === undefined ? '' : translate(`wizard.mountPath.address.${setup.api}`);
}

function declarationOf(column: Exclude<Column, 'page'>, name: string, domain: string | undefined, columns: readonly Column[]): GenerationRequest {
  const where = domain === undefined ? {} : { domain };
  switch (column) {
    case 'mysql':
      return { kind: 'view', view: name, store: 'sql', ...where };
    case 'postgres':
      // Beside MySQL, PostgreSQL is a named instance of the infra: the view names it too.
      return { kind: 'view', view: name, store: 'sql', ...where, ...(columns.includes('mysql') ? { database: 'postgres' } : {}) };
    case 'mongo':
      // Beside a SQL database, the document one is named in the infra: the view names it too.
      return { kind: 'view', view: name, store: 'mongo', ...where, ...(columns.includes('mysql') || columns.includes('postgres') ? { database: DOCUMENTS_INSTANCE } : {}) };
    case 'http':
      return { kind: 'system', name, family: 'ExternalAPI', withBehaviour: false, ...where };
  }
}

/** Where the suite lives: what the project's `.feature` files show, confirmed; asked only when nothing shows it. */
async function askTestsRoot(projectRoot: string, prompter: Prompter, translate: Translate<MessageKey>): Promise<string> {
  const detected = detectTestRoots(projectRoot);
  const askFolder = async (key: MessageKey, defaultValue: string) => (await prompter.input(translate(key), defaultValue)).trim();
  const [only] = detected;

  if (only === undefined) return askFolder('wizard.ask.whereNone', suggestedTestsRoot(projectRoot));
  if (detected.length === 1) {
    const confirmed = await prompter.confirm(translate('wizard.ask.confirmRoot', { dir: only.dir, count: only.featureFiles }), true);
    return confirmed ? only.dir : askFolder('wizard.ask.where', only.dir);
  }
  const chosen = await prompter.select(translate('wizard.ask.whichRoot'), [
    ...detected.map((root) => ({ value: root.dir, name: translate('wizard.choice.root', { dir: root.dir, count: root.featureFiles }) })),
    { value: OTHER_FOLDER, name: translate('wizard.choice.otherFolder') },
  ]);
  return chosen === OTHER_FOLDER ? askFolder('wizard.ask.where', only.dir) : chosen;
}

function suggestedTestsRoot(projectRoot: string): string {
  // A project whose root holds semantics/ has chosen it: its tsconfig checks the suite there.
  if (fs.existsSync(path.join(projectRoot, 'semantics'))) return '.';
  return CANDIDATE_TEST_ROOTS.find((candidate) => fs.existsSync(path.join(projectRoot, candidate))) ?? 'test/integration';
}

/**
 * What will be written, each with the file it becomes, read before anything is: a typo is cheaper
 * here than on disk. Grouped by nature, the infra, then the actors, then what the domains hold.
 */
function recap(
  setup: InitSetup,
  declarations: readonly GenerationRequest[],
  paths: Readonly<Record<string, string>>,
  domains: readonly string[],
  { semanticsDir, testsRoot }: { readonly semanticsDir: string; readonly testsRoot: string },
  translate: Translate<MessageKey>,
): string {
  const infra = [
    setup.infra,
    ...(setup.databases ?? []).map((database) => (database.store === 'mongo' ? 'MongoDB' : database.engine === 'postgres' ? 'PostgreSQL' : 'MySQL')),
    ...(setup.kafka === true ? ['Kafka'] : []),
    ...(setup.rabbitmq === true ? ['RabbitMQ'] : []),
    ...(setup.redis === true ? ['Redis'] : []),
    ...(setup.api === undefined ? [] : [translate(`wizard.recap.api.${setup.api}` as MessageKey)]),
  ].join(', ');
  const relative = (file: string) => path.relative(testsRoot, file);
  const blocks: (readonly [string, string])[][] = [
    [[translate('wizard.recap.infra', { infra }), relative(path.join(semanticsDir, 'init.ts'))] as const],
    declarations.filter((declaration) => declaration.kind === 'actor').map((declaration) => line(declaration)),
    declarations.filter((declaration) => declaration.kind !== 'actor').map((declaration) => line(declaration)),
    // Beside the project, where check and the run read it, and not in the suite.
    Object.entries(paths).map(([api, mountPath]) => [translate('wizard.recap.mountPath', { api, address: mocksAddress(setup, translate), path: mountPath }), RUN_CONFIG_FILE] as const),
    domains.map((domain) => [translate('wizard.recap.domain', { domain }), featureFolder(domain)] as const),
  ].filter((block) => block.length > 0);
  function line(declaration: GenerationRequest): readonly [string, string] {
    return [describeDeclaration(declaration, translate), relative(declarationFile(declaration, semanticsDir))];
  }

  const width = Math.max(...blocks.flat().map(([description]) => description.length));
  const rendered = blocks.map((block) => block.map(([description, file]) => `  ${description.padEnd(width)}   (${file})`).join('\n'));
  return [translate('wizard.recap.title'), ...rendered].join('\n\n');
}

function describeDeclaration(declaration: GenerationRequest, translate: Translate<MessageKey>): string {
  const domain = 'domain' in declaration && declaration.domain !== undefined ? ` · ${declaration.domain}` : '';
  switch (declaration.kind) {
    case 'actor':
      return translate('wizard.recap.actor', { name: declaration.name, kind: declaration.actorKind });
    case 'view':
      return `${translate(viewColumn(declaration))} ${declaration.view}${domain}`;
    case 'system':
      return `${translate('wizard.column.http')} ${declaration.name}${domain}`;
    case 'page': {
      const refusal = REFUSAL_PAGES.find((candidate) => candidate.role === declaration.role);
      if (refusal !== undefined) return translate('wizard.recap.refusalPage', { status: refusal.status, route: declaration.route });
      return `${translate('wizard.column.page')} ${declaration.name} (${declaration.route})`;
    }
    case 'table':
      return declaration.table;
  }
}

function viewColumn(declaration: { readonly store: string; readonly database?: string }): MessageKey {
  if (declaration.store === 'mongo') return 'wizard.column.mongo';
  return declaration.database === 'postgres' ? 'wizard.column.postgres' : 'wizard.column.mysql';
}

/** init.ts first, then each declaration listed in it as it is written. */
function writeSuite(
  semanticsDir: string,
  testsRoot: string,
  setup: InitSetup,
  declarations: readonly GenerationRequest[],
): GenerationPlan[] {
  const init: FileWrite = { file: path.join(semanticsDir, 'init.ts'), content: initSource(setup, '  '), created: true };
  applyPlan({ writes: [init], manual: [] });
  const plans: GenerationPlan[] = [
    { writes: [init], manual: [] },
    ...declarations.map((declaration) => {
      const plan = planGeneration(declaration, readSemanticsLayout(testsRoot));
      applyPlan(plan);
      return plan;
    }),
  ];
  return [...plans, withSemanticTypes({ writes: [], manual: [] }, init.file)];
}

function summary(plans: readonly GenerationPlan[], testsRoot: string, translate: Translate<MessageKey>): string {
  // A file written twice (init.ts, then each listing in it) is reported once, as created.
  const byFile = new Map<string, FileWrite>();
  for (const write of plans.flatMap((plan) => plan.writes)) {
    const known = byFile.get(write.file);
    byFile.set(write.file, known === undefined ? write : { ...write, created: known.created || write.created });
  }
  const merged: GenerationPlan = { writes: [...byFile.values()], manual: plans.flatMap((plan) => plan.manual) };
  return ['', describePlan(merged, testsRoot, false, translate)].join('\n');
}

/** The folder of a domain's scenarios, relative to the suite. */
function featureFolder(domain: string): string {
  return `features/${domain}/`;
}

/** The connections `init.ts` reads, with their defaults, then what to do next, numbered. */
function nextSteps(setup: InitSetup, domains: readonly string[], initFile: string, translate: Translate<MessageKey>): string {
  const connections = initConnections(setup);
  const width = Math.max(...connections.map((connection) => connection.variable.length));
  const folders = domains.map(featureFolder).join(', ');
  const steps = [
    ...(setup.databases !== undefined ? [translate('wizard.next.tables')] : []),
    ...(domains.length > 0 ? [translate('wizard.next.features', { folders })] : []),
    translate('wizard.next.useCases'),
    translate('wizard.next.sentences'),
    translate('wizard.next.run'),
  ];
  return [
    '',
    translate('wizard.connections', { file: initFile }),
    ...connections.map((connection) => `  ${connection.variable.padEnd(width)}  ${connection.fallback}`),
    translate('wizard.next.title'),
    ...steps.map((step, index) => `  ${index + 1}. ${step}`),
  ].join('\n');
}
