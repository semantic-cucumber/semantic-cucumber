import path from 'node:path';
import { discover, fromDirectory } from '../analysis/sources/discovery';
import { diskSources, whenAFile, type ProjectSources } from '../analysis/sources/project-sources';
import { posixPath } from '../support/posix-path';
import { withSourcesFollowed } from '../analysis/phrases/followed-sources';
import { readDeclarationSites, type DeclarationSites } from '../analysis/declarations/declaration-sites';
import { readInfra, shapeOfEverySuite, type InfraRead } from '../analysis/declarations/infra';
import { readSystemDeclarations, resolveSystemSites, type SystemSite } from '../analysis/declarations/system-sites';
import { readFeature, type StepOccurrence } from '../analysis/sources/feature-corpus';
import { buildModels, type ScenarioModel } from './scenario-model';
import type { UseCaseTagRefusal } from './events/event-use-case';
import { declaredTriggerProblems, playedTriggerProblems, type TriggerProblem } from './triggers/trigger-problems';
import { analyse, type Analysis, type ProjectTypes } from '../analysis/checks/role-check';
import { FeatureDomains, orphanDomains, type OrphanDomain } from '../analysis/sources/feature-domains';
import { scenarioCollisions, type ScenarioCollision } from '../analysis/checks/scenario-collisions';
import { domainOfPath, readActions, type AccessProblem, type ActionDeclaration, type ShapeProblem } from '../analysis/declarations/actions';
import { readActorProperties } from '../analysis/declarations/actor-properties';
import { eventAddressProblems, producerOfPath, readEvents, type EventDeclaration } from '../analysis/declarations/events';
import { messageFactoryProblems, type MessageFactoryProblems } from '../analysis/checks/message-factories';
import { sharedMessageNames, type SharedMessageName } from '../analysis/checks/shared-message-names';
import { actorRegistrations, readActorKinds, readActorRoles, readActorTypeByClass, type ActorKind } from '../analysis/declarations/actor-kinds';
import { readSystemFamilies, BROWSER_STATE_FAMILIES, type SystemFamily } from '../analysis/declarations/families';
import { familiesOfPage } from '../analysis/declarations/page-families';
import { miswrittenPageRoutesOf, readPages, unreadLocatorsOf, type PageDeclaration } from '../analysis/declarations/pages';
import { readOperations, readOperationBindings, buildApiInventory, declaredRoutes, type ApiSystem } from '../analysis/phrases/operations';
import { routeOverlaps, type DeclaredRoute, type RouteOverlap } from '../vocabulary/route-overlaps';
import { mountPointProblems, type MountPointProblem } from '@semantic-cucumber/system/internal';
import { unknownMountBackends, type UnknownMountBackends } from '../vocabulary/mount-point-refusals';
import { placeholderProblems, type PlaceholderProblems } from '../analysis/checks/unknown-placeholders';
import { parameterTypeCoincidences, registryOwner, staticRegistry, type ParameterTypeCoincidence } from '../analysis/checks/parameter-type-coincidences';
import { readActorTypes, readParameterTypes } from '../analysis/phrases/parameter-types';
import { readDeclarations, readStubHelpers, type StepDeclaration } from '../analysis/declarations/step-declarations';
import type { UnreadHelperMock } from '../analysis/declarations/helper-calls/helper-calls';
import { SystemResolver } from './scenario-building/system-resolver';
import { withHeldSystems, type SystemsOfSteps } from './scenario-building/held-reading';
import type { HeldSystems } from './facts/run/held-systems';
import { actionProblemsOf, uiStartsUnread, uiWiderThanPage } from './action-problems';
import { unresolvedMocksOf, type UnresolvedMock } from './scenario-building/unresolved-mocks';
import { unusedLegacyBodies, type UnusedLegacyBody } from '../analysis/declarations/legacy-bodies';
import { misplacedActorsImports, type MisplacedActorsImport } from '../analysis/checks/misplaced-actors-imports';
import { publicIdentityMembers, type PublicIdentityMember } from '../analysis/checks/public-identity-members';
import { misplacedActs, type MisplacedAct } from '../analysis/checks/misplaced-acts';
import { refusalsByRoute, type RefusalByRoute } from '../analysis/checks/refusal-by-route';
import type { UnreadValue } from '../analysis/sources/written-values';
import { StepMatcher } from '../analysis/phrases/matcher';
import { sharedPhraseCollisions, type SharedPhraseCollision } from '../analysis/phrases/shared-phrases';
import type { ParameterTypeDeclaration, KnownDefinition } from '../vocabulary/steps/suite-definitions';

export interface CheckOptions {
  readonly root: string;
  /** Without it, `.feature` files are searched across the whole project. */
  readonly features?: string;
  /** Without it, step definitions are searched across the whole project. */
  readonly steps?: string;
  /** Where the project is read: the disk by default, an editor's text over it in the language server. */
  readonly sources?: ProjectSources;
  /** `mocks.mountPoints` of `semantic-cucumber.json`, by backend: only routes at one address can be shared. */
  readonly mountPoints?: Readonly<Record<string, string>>;
  readonly heldSystems?: HeldSystems;
}

export interface CheckResult extends Analysis, MessageFactoryProblems {
  readonly featureFiles: number;
  readonly stepFiles: number;
  /** One per scenario, empty until a definition is enriched. */
  readonly models: readonly ScenarioModel[];
  readonly actions: readonly ActionDeclaration[];
  readonly events: readonly EventDeclaration[];
  readonly families: readonly SystemFamily[];
  /** Absent for an actor type not yet reclassified. */
  readonly actorKinds: Readonly<Record<string, ActorKind>>;
  /** `Customer` → `customer`; empty when no actor map is read. */
  readonly actorTypeByClass: Readonly<Record<string, string>>;
  /** The mockable third-party endpoints by system, for the « APIs » view. */
  readonly apis?: readonly ApiSystem[];
  /** The front pages the corpus declares (`UI.page|layout`) — absent from a back corpus's fixtures. */
  readonly pages?: readonly PageDeclaration[];
  /** The regex steps' capture groups that a parameter type of the suite takes over. */
  readonly parameterTypeCoincidences: readonly ParameterTypeCoincidence[];
  /** The semantic phrases the run would refuse before its first scenario. */
  readonly placeholders: PlaceholderProblems;
  /** The `.forLegacyScenarios` bodies no scenario plays any more. */
  readonly unusedLegacyBodies: readonly UnusedLegacyBody[];
  /** The steps a semantic phrase and an old definition both match, which Cucumber refuses. */
  readonly sharedPhraseCollisions: readonly SharedPhraseCollision[];
  /** The roles, reasons, scopes and ways the analysis could not read to their value. */
  readonly unreadValues: readonly UnreadValue[];
  readonly unreadHelperMocks: readonly (UnreadHelperMock & { readonly file: string; readonly line: number })[];
  /** The mocks of semantic steps that no declared system or operation bears, which the report does not count. */
  readonly unresolvedMocks: readonly UnresolvedMock[];
  /** The HTTP actions whose access is missing or not read. */
  readonly accessProblems: readonly ActionAccessProblem[];
  /** The actions nothing triggers, or whose route lacks its method or path. */
  readonly shapeProblems: readonly ActionShapeProblem[];
  /** The use cases of the screen whose exec opens no page the analysis can name. */
  readonly uiStartsUnread: readonly { readonly file: string; readonly line: number; readonly action: string }[];
  /** A use case of the screen a visitor may play, starting on a page only a signed-in user sees: the page beside it. */
  readonly uiWiderThanPage: readonly { readonly file: string; readonly line: number; readonly action: string; readonly expression: string }[];
  readonly refusalsByRoute: readonly RefusalByRoute[];
  readonly misplacedActs: readonly MisplacedAct[];
  /** `Actors` imported on a front from the entry of a back, or the reverse. */
  readonly misplacedActorsImports: readonly MisplacedActorsImport[];
  readonly publicIdentityMembers: readonly PublicIdentityMember[];
  readonly unreadLocators: readonly { readonly file: string; readonly element: string; readonly expression: string }[];
  /** The pages whose route is not written from its first `/`, which the run refuses to declare. */
  readonly miswrittenPageRoutes: readonly MiswrittenPageRoute[];
  /** What `initSemantics({ infra })` builds, when it can be read: a front is known by it before it declares a page. */
  readonly infraShape?: 'front' | 'back';
  /** The events declared more than once, with every place. */
  readonly duplicateEvents: readonly DuplicateEvent[];
  /** Not refused: the report matches a received message on its name alone. */
  readonly sharedMessageNames: readonly SharedMessageName[];
  /** The events whose topic or name is not written in plain. */
  readonly unreadEventAddresses: readonly UnreadEventAddress[];
  /** The scenarios of an event whose `@use-case` tag is missing or names no use case they can test. */
  readonly useCaseTagProblems: readonly UseCaseTagProblem[];
  /** The steps that play a use case of several triggers without a trigger the analysis can read and knows. */
  readonly triggerProblems: readonly TriggerProblem[];
  /** The folders of `semantics/domains/` that `features/` has not. */
  readonly orphanDomains: readonly OrphanDomain[];
  /** The scenarios of several files the report could not tell apart. */
  readonly scenarioCollisions: readonly ScenarioCollision[];
  /** Routes of two backends one call could reach on their shared mock server. */
  readonly routeOverlaps: readonly RouteOverlap[];
  /** The mount points of `semantic-cucumber.json` the run could not place mocks under. */
  readonly mountPointProblems: readonly MountPointProblem[];
  /** The mount points that name no backend of a declared external API. */
  readonly unknownMountBackends: UnknownMountBackends;
  /** What an editor works on: every definition, every step as played, the phrases' language, the declarations' places. */
  readonly editor: EditorAnalysis;
}

export interface EditorAnalysis {
  readonly declarations: readonly StepDeclaration[];
  readonly occurrences: readonly StepOccurrence[];
  readonly parameterTypes: readonly ParameterTypeDeclaration[];
  readonly actorTypes: readonly string[];
  readonly sites: DeclarationSites;
  readonly systems: readonly SystemSite[];
  /** What `initSemantics` builds, and where it is called. */
  readonly infra?: InfraRead;
  /** The routes the external APIs answer, at the address of the mock server their backend is mounted on. */
  readonly routes: readonly DeclaredRoute[];
  /** `mocks.mountPoints` by backend, left empty when one cannot be read: the routes are then all compared at the root. */
  readonly mountPoints: Readonly<Record<string, string>>;
}

export interface SourceSite {
  readonly file: string;
  readonly line: number;
}

export interface UseCaseTagProblem extends UseCaseTagRefusal, SourceSite {
  readonly scenario: string;
}

export interface DuplicateEvent {
  readonly topic: string;
  readonly event: string;
  readonly sites: readonly SourceSite[];
}

export type { MissingFactory, UnknownFactory, UnnamedFactory } from '../analysis/checks/message-factories';

export interface MiswrittenPageRoute extends SourceSite {
  readonly page: string;
  readonly route: string;
  readonly corrected?: string;
  readonly declaresAQuery?: true;
}

export interface UnreadEventAddress extends SourceSite {
  readonly name: string;
}

export interface ActionAccessProblem extends AccessProblem {
  readonly file: string;
  readonly action: string;
}

export interface ActionShapeProblem extends ShapeProblem {
  readonly file: string;
  readonly action: string;
}

/** Runs nothing (no Cucumber, database or container), so it can run fifty times while a scenario is written, and in CI. */
export function check(options: CheckOptions): CheckResult {
  const sources = options.sources ?? diskSources;
  const reading = projectReadingOf(options, sources);
  const systems = systemsOfSteps(reading, options.heldSystems);
  const models = modelsOf(reading, systems);
  const editor = editorAnalysisOf(reading, sources, options.mountPoints ?? {});
  return {
    ...analyse(reading.declarations, reading.occurrences, reading.types),
    models,
    ...declaredOf(reading, systems),
    ...problemsOf(reading, systems, models, options.mountPoints, shapeOfEverySuite(reading.declarationFiles, whenAFile(sources))),
    featureFiles: reading.featureFiles.length,
    stepFiles: reading.steps.length,
    ...(editor.infra?.shape === undefined ? {} : { infraShape: editor.infra.shape }),
    editor,
  };
}

interface ReadFile {
  readonly file: string;
  readonly relative: string;
  readonly source: string;
}

interface SystemsReading {
  readonly operations: ReturnType<typeof readOperations>;
  readonly operationBindings: ReturnType<typeof readOperationBindings>;
  readonly families: readonly SystemFamily[];
  readonly actorKinds: Readonly<Record<string, ActorKind>>;
  readonly actorTypeByClass: Readonly<Record<string, string>>;
  readonly defaultRoles: ReturnType<typeof readActorRoles>;
  readonly pages: readonly PageDeclaration[];
  readonly unreadLocators: CheckResult['unreadLocators'];
  readonly miswrittenPageRoutes: CheckResult['miswrittenPageRoutes'];
}

interface ProjectReading {
  readonly root: string;
  readonly featureFiles: readonly string[];
  readonly steps: readonly ReadFile[];
  /** The steps and the systems' files alike: where operations, events, actors and the infra are declared. */
  readonly declarationFiles: readonly ReadFile[];
  /** Every source searched: a channel and its message factories are declared through an adapter package on a front. */
  readonly channelSources: readonly string[];
  readonly occurrences: readonly StepOccurrence[];
  readonly declarations: readonly StepDeclaration[];
  readonly types: Required<ProjectTypes>;
  readonly actionsByFile: readonly { readonly file: string; readonly actions: readonly ActionDeclaration[] }[];
  readonly eventsByFile: readonly { readonly file: string; readonly events: readonly EventDeclaration[] }[];
  readonly propertyReadings: readonly ReturnType<typeof readActorProperties>[];
  readonly systems: SystemsReading;
}

function projectReadingOf(options: CheckOptions, sources: ProjectSources): ProjectReading {
  const { featureFiles, stepFiles, systemFiles, sourceFiles } =
    options.features === undefined && options.steps === undefined
      ? discover(options.root, sources)
      : fromDirectory(options.root, options.features, options.steps, sources);
  const steps = stepFiles.map((file) => readFileOf(file, options.root, sources));
  const declarationFiles = [...new Set([...stepFiles, ...systemFiles])].map((file) => readFileOf(file, options.root, sources));
  // Operations and stub helpers live where systems are declared, outside the steps. Read before the declarations: a
  // step calling `catalogProducts.areListed(…)` must depend on `catalog:products:readProduct`, which that helper mocks.
  const stubHelpers = readStubHelpers(declarationFiles.map(({ source }) => source));
  const systems = systemsOf(declarationFiles, sources);
  const pages = new Set(systems.pages.filter((page) => page.kind === 'page').map((page) => page.variable));
  return {
    root: options.root,
    featureFiles,
    steps,
    declarationFiles,
    channelSources: sourceFiles.map((file) => sources.read(file)),
    occurrences: featureFiles.flatMap((file) => readFeature(file, options.root, sources)),
    declarations: stepFiles.flatMap((file) => readDeclarations(file, options.root, stubHelpers, sources, pages)),
    types: projectTypesOf(declarationFiles),
    // An action's domain comes from its folder (`domains/<d>/`), hence the path and not only the content.
    actionsByFile: declarationFiles.map(({ file, relative, source }) => ({ file: relative, actions: readActions(source, domainOfPath(file), file, sources) })),
    // An event is declared once by its producer, in `semantics/messages/<producer>.ts` or in an action's entry: read on
    // every source, steps and systems alike.
    eventsByFile: declarationFiles.map(({ relative, source }) => ({ file: relative, events: readEvents(source, { domain: domainOfPath(relative), producer: producerOfPath(relative) }) })),
    propertyReadings: declarationFiles.map(({ file, relative, source }) => readActorProperties(source, { file, relative, sources })),
    systems,
  };
}

function readFileOf(file: string, root: string, sources: ProjectSources): ReadFile {
  return { file, relative: posixPath(path.relative(root, file)), source: sources.read(file) };
}

function projectTypesOf(declarationFiles: readonly ReadFile[]): Required<ProjectTypes> {
  // The actor types the phrases name: the `actors` map of `initSemantics`, read where it is declared.
  const actorTypes = declarationFiles.flatMap(({ source }) => [...readActorTypes(source), ...actorRegistrations(source).map(([type]) => type)]);
  return { parameterTypes: declarationFiles.flatMap(({ source }) => readParameterTypes(source)), actorTypes: [...new Set(actorTypes)] };
}

function systemsOf(declarationFiles: readonly ReadFile[], sources: ProjectSources): SystemsReading {
  const declared = declarationFiles.map(({ source }) => source);
  const pagesByFile = declarationFiles.map(({ file, relative, source }) => ({ relative, pages: readPages(source, { file, sources }) }));
  return {
    operations: declared.flatMap((source) => readOperations(source)),
    operationBindings: declared.flatMap((source) => readOperationBindings(source)),
    // Front pages have no `extends Systems.*` class: without their own reading, a proof on `Layout.toasts` falls
    // back to an external API and its toast does not count as an output.
    families: [
      ...declarationFiles.flatMap(({ file, source }) => readSystemFamilies(source, { file, sources })),
      ...pagesByFile.flatMap(({ pages }) => pages.flatMap(familiesOfPage)),
      ...BROWSER_STATE_FAMILIES,
    ],
    // Actor classes and the registration map may live in separate files: read across all sources.
    actorKinds: Object.fromEntries(readActorKinds(declared)),
    actorTypeByClass: Object.fromEntries(readActorTypeByClass(declared)),
    defaultRoles: readActorRoles(declared),
    pages: pagesByFile.flatMap(({ pages }) => pages),
    unreadLocators: pagesByFile.flatMap(({ relative, pages }) => pages.flatMap((page) => unreadLocatorsOf(page).map((unread) => ({ file: relative, ...unread })))),
    miswrittenPageRoutes: pagesByFile.flatMap(({ relative, pages }) => miswrittenPageRoutesOf(pages).map((miswritten) => ({ file: relative, ...miswritten }))),
  };
}

function systemsOfSteps(reading: ProjectReading, held: HeldSystems | undefined): SystemsOfSteps {
  const { operations, operationBindings: bindings, families } = reading.systems;
  const declarations = withSourcesFollowed(reading.declarations, reading.declarationFiles.map(({ source }) => source));
  return withHeldSystems({ declarations, operations, bindings, families }, held);
}

function modelsOf(reading: ProjectReading, { declarations, operations, bindings, families }: SystemsOfSteps): ScenarioModel[] {
  return buildModels(
    declarations,
    reading.occurrences,
    reading.types.parameterTypes,
    reading.types.actorTypes,
    reading.actionsByFile.flatMap(({ actions }) => actions),
    operations,
    bindings,
    families,
    reading.systems.defaultRoles,
    reading.propertyReadings.flatMap(({ declarations: properties }) => properties),
    reading.eventsByFile.flatMap(({ events }) => events),
  );
}

function declaredOf(reading: ProjectReading, { operations, bindings, families }: SystemsOfSteps): Pick<CheckResult, 'actions' | 'events' | 'families' | 'actorKinds' | 'actorTypeByClass' | 'apis' | 'pages'> {
  const { actorKinds, actorTypeByClass, pages } = reading.systems;
  return {
    actions: reading.actionsByFile.flatMap(({ actions }) => actions),
    events: reading.eventsByFile.flatMap(({ events }) => events),
    families,
    actorKinds,
    actorTypeByClass,
    apis: buildApiInventory(operations, bindings, families),
    pages,
  };
}

type CheckProblems = Omit<CheckResult, keyof Analysis | keyof ReturnType<typeof declaredOf> | 'models' | 'featureFiles' | 'stepFiles' | 'editor'>;

function problemsOf(reading: ProjectReading, systems: SystemsOfSteps, models: readonly ScenarioModel[], mountPoints: CheckOptions['mountPoints'], infraShape: InfraRead['shape']): CheckProblems {
  const { declarations, occurrences, types, eventsByFile, declarationFiles } = reading;
  const matcher = StepMatcher.shared(types.parameterTypes, types.actorTypes);
  const actions = reading.actionsByFile.flatMap(({ actions }) => actions);
  return {
    parameterTypeCoincidences: suiteTypeCoincidences(declarations, types.parameterTypes),
    placeholders: placeholderProblems(declarations, types.parameterTypes, types.actorTypes),
    unusedLegacyBodies: unusedLegacyBodies(declarations, occurrences, matcher),
    unreadValues: [...declarations.flatMap((declaration) => declaration.unreadValues ?? []), ...reading.propertyReadings.flatMap(({ unread }) => unread)],
    unreadHelperMocks: declarations.flatMap(({ file, line, unreadHelperMocks }) => (unreadHelperMocks ?? []).map((mock) => ({ file, line, ...mock }))),
    unresolvedMocks: unresolvedMocksOf(systems.declarations, new SystemResolver(systems.operations, systems.bindings, systems.families)),
    accessProblems: actionProblemsOf(reading.actionsByFile, 'accessProblem'),
    shapeProblems: actionProblemsOf(reading.actionsByFile, 'shapeProblem'),
    uiStartsUnread: uiStartsUnread(reading.actionsByFile),
    uiWiderThanPage: uiWiderThanPage(reading.actionsByFile, reading.systems.pages),
    refusalsByRoute: refusalsByRoute(declarations, reading.systems.pages),
    misplacedActs: misplacedActs(declarations, reading.actionsByFile, (typeName) => matcher.isActorType(typeName)),
    misplacedActorsImports: misplacedActorsImports(declarationFiles, infraShape),
    publicIdentityMembers: publicIdentityMembers(declarationFiles),
    unreadLocators: reading.systems.unreadLocators,
    miswrittenPageRoutes: reading.systems.miswrittenPageRoutes,
    duplicateEvents: duplicateEvents(eventsByFile),
    sharedMessageNames: sharedMessageNames(eventsByFile),
    ...messageFactoryProblems(eventsByFile, actions, reading.channelSources),
    useCaseTagProblems: useCaseTagProblems(models),
    scenarioCollisions: scenarioCollisions(occurrences),
    ...mountPointFindings(reading, mountPoints ?? {}),
    orphanDomains: orphanDomains(
      declarationFiles.map(({ relative }) => relative),
      new FeatureDomains(reading.featureFiles.map((file) => posixPath(path.relative(reading.root, file))), ''),
    ),
    triggerProblems: [...declaredTriggerProblems(declarations, actions), ...playedTriggerProblems(models)],
    unreadEventAddresses: declarationFiles.flatMap(({ relative, source }) => eventAddressProblems(source).map((problem) => ({ ...problem, file: relative }))),
    sharedPhraseCollisions: sharedPhraseCollisions(
      occurrences.map((occurrence) => occurrence.text),
      declarations.map((declaration) => knownDefinition(declaration, matcher)),
    ),
  };
}

// A mount point that cannot be read leaves no address to compare routes at: it is said alone.
function mountPointFindings(reading: ProjectReading, mountPoints: Readonly<Record<string, string>>): Pick<CheckProblems, 'routeOverlaps' | 'mountPointProblems' | 'unknownMountBackends'> {
  const problems = mountPointProblems(mountPoints);
  const routes = mockedRoutes(reading, mountPoints);
  return {
    mountPointProblems: problems,
    unknownMountBackends: unknownMountBackends(mountPoints, declaredBackendsOf(reading)),
    routeOverlaps: problems.length === 0 ? routeOverlaps(routes) : [],
  };
}

function declaredBackendsOf(reading: ProjectReading): string[] {
  return reading.systems.operationBindings.map((binding) => binding.backend ?? binding.system);
}

function readableMountPoints(mountPoints: Readonly<Record<string, string>>): Readonly<Record<string, string>> {
  return mountPointProblems(mountPoints).length === 0 ? mountPoints : {};
}

function mockedRoutes(reading: ProjectReading, mountPoints: Readonly<Record<string, string>>): DeclaredRoute[] {
  return declaredRoutes(reading.systems.operations, reading.systems.operationBindings, readableMountPoints(mountPoints));
}

function editorAnalysisOf(reading: ProjectReading, sources: ProjectSources, mountPoints: Readonly<Record<string, string>>): EditorAnalysis {
  const declared = reading.declarationFiles.map(({ relative, source }) => ({ file: path.join(reading.root, relative), source }));
  return {
    declarations: reading.declarations,
    occurrences: reading.occurrences,
    parameterTypes: reading.types.parameterTypes,
    actorTypes: reading.types.actorTypes,
    sites: declarationSites(declared.map(({ file }) => file), sources),
    systems: resolveSystemSites(declared.map(({ file, source }) => readSystemDeclarations(file, source))),
    ...infraOf(declared, sources),
    routes: mockedRoutes(reading, mountPoints),
    mountPoints: readableMountPoints(mountPoints),
  };
}

function infraOf(files: readonly { file: string; source: string }[], sources: ProjectSources): { infra?: InfraRead } {
  const infra = readInfra(files, whenAFile(sources));
  return infra === undefined ? {} : { infra };
}

function declarationSites(files: readonly string[], sources: ProjectSources): DeclarationSites {
  const read = files.map((file) => readDeclarationSites(file, sources.read(file)));
  return {
    useCases: read.flatMap(({ useCases }) => useCases),
    classes: read.flatMap(({ classes }) => classes),
    actorRosters: read.flatMap(({ actorRosters }) => actorRosters),
    actorEntries: read.flatMap(({ actorEntries }) => actorEntries),
    pages: read.flatMap(({ pages }) => pages),
    events: read.flatMap(({ events }) => events),
  };
}

function duplicateEvents(eventsByFile: readonly { readonly file: string; readonly events: readonly EventDeclaration[] }[]): DuplicateEvent[] {
  const sitesByAddress = new Map<string, { topic: string; event: string; sites: SourceSite[] }>();
  for (const { file, events } of eventsByFile) {
    for (const event of events) {
      const address = `${event.bus ?? ''}\u0000${event.topic}\u0000${event.id}`;
      const found = sitesByAddress.get(address) ?? { topic: event.topic, event: event.id, sites: [] };
      found.sites.push({ file, line: event.line });
      sitesByAddress.set(address, found);
    }
  }
  return [...sitesByAddress.values()].filter(({ sites }) => sites.length > 1);
}

// The rows of an outline share their tag: one problem per place, under the first row's name.
function useCaseTagProblems(models: readonly ScenarioModel[]): UseCaseTagProblem[] {
  const byPlace = new Map<string, UseCaseTagProblem>();
  for (const { feature, scenario, useCaseRefusal } of models) {
    if (useCaseRefusal === undefined) continue;
    const place = `${feature}:${useCaseRefusal.line}`;
    if (!byPlace.has(place)) byPlace.set(place, { file: feature, scenario, ...useCaseRefusal });
  }
  return [...byPlace.values()];
}

function knownDefinition(declaration: StepDeclaration, matcher: StepMatcher): KnownDefinition {
  return {
    site: { source: declaration.source, file: declaration.file, line: declaration.line },
    semantic: declaration.operation !== undefined && !(declaration.pattern instanceof RegExp),
    matches: (text) => matcher.matches(text, declaration.pattern),
  };
}

function suiteTypeCoincidences(
  declarations: readonly StepDeclaration[],
  parameterTypes: readonly ParameterTypeDeclaration[],
): ParameterTypeCoincidence[] {
  const suiteNames = new Set(parameterTypes.map(({ name }) => name));
  const registry = staticRegistry(parameterTypes.map(({ name, regexp }) => ({ name, regexps: [regexp] })));
  return parameterTypeCoincidences(
    declarations.flatMap(({ pattern, file, line }) => (pattern instanceof RegExp ? [{ pattern, file, line }] : [])),
    registryOwner(registry, (name) => suiteNames.has(name)),
  );
}
