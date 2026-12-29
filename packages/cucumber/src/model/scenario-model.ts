import type { UseCaseTagRefusal } from './events/event-use-case';
import type { TriggerChoice, TriggerRefusal } from './triggers/trigger-choice';
import type { ActionDeclaration } from '../analysis/declarations/actions';
import type { ActorPropertyDeclaration } from '../analysis/declarations/actor-properties';
import type { EventDeclaration } from '../analysis/declarations/events';
import type { StepOccurrence } from '../analysis/sources/feature-corpus';
import { scenariosWithPlainSteps } from '../analysis/declarations/legacy-bodies';
import { phraseSlots, StepMatcher } from '../analysis/phrases/matcher';
import type { SystemFamily } from '../analysis/declarations/families';
import type { OperationKind, OperationBinding, OperationDeclarationInfo } from '../analysis/phrases/operations';
import type { ResolvedDeclaration } from './scenario-building/resolved-declaration';
import { extractFacts, type SemanticOperation } from '../vocabulary/steps/convention';
import type { DependencyRole } from './dependencies/dependency-role';
import type { OutageState } from './dependencies/dependency-outage';
import type { ParameterTypeDeclaration } from '../vocabulary/steps/suite-definitions';
import { freeze, startedModel, type ModelInProgress } from './scenario-building/model-in-progress';
import { recordObservations, recordStubbedDependencies } from './scenario-building/observation-recording';
import { OPERATION_RECORDERS, recordPlayedAction, type CorpusNames, type SemanticReading } from './scenario-building/operation-recorders';
import { SystemResolver } from './scenario-building/system-resolver';
import { countedMocksOf, mocks } from './scenario-building/unresolved-mocks';
import type { StartedBy } from './scenario-start';
import type { StepPattern } from '../vocabulary/steps/step-pattern';

export { operationFamily } from './scenario-building/system-resolver';

export interface ScenarioModel {
  readonly feature: string;
  readonly scenario: string;
  /** The line of the scenario heading. */
  readonly line: number;
  /** What joins the scenario to its run (`scenarioKey`). */
  readonly key: string;
  /** The `Rule` it is written under. */
  readonly rule?: string;
  /** The line of the `Examples` row it plays. */
  readonly exampleLine?: number;
  readonly actors: readonly string[];
  readonly actions: readonly string[];
  /** Each action under the actor of the step that performs it. Optional like `events`: always set by
   * `freeze`, test fixtures need not give it. */
  readonly performances?: readonly Performance[];
  /** The declared `id` of each event received. Optional: always set by `freeze`, test fixtures need not give it. */
  readonly events?: readonly string[];
  /** The use case its event triggers, named by its `@use-case` tag, played by no actor. */
  readonly triggered?: readonly string[];
  /** Why its event is attributed to no use case: the tag is missing or names none it can. */
  readonly useCaseRefusal?: UseCaseTagRefusal;
  /** The triggers it plays of the use cases several endpoints serve. */
  readonly triggerChoices?: readonly TriggerChoice[];
  /** A value its Gherkin gives `.by` that the use case has no trigger for. */
  readonly triggerRefusal?: TriggerRefusal;
  readonly outcomes: readonly string[];
  readonly entities: readonly string[];
  /** What the scenario sets for each of its actors, one entry per actor type. */
  readonly actorSettings: readonly ActorSetting[];
  /** The scope `Given.ResourceInScope` places the resources in, whoever acts. */
  readonly resourceScope: readonly string[];
  /** Set by any `Given.ResourceInScope`, even one whose scope is a placeholder that shows no label. */
  readonly resourceScopeExplicit: boolean;
  /** Commands and emissions towards third parties, resolved statically from the identifiers the analysis caught. */
  readonly writes: readonly OutboundEffect[];
  /** Internal state writes (database, cache) the scenario asserts. */
  readonly stateChanges?: readonly StateEffect[];
  /**
   * Verified absences (`none()`): side effects the scenario proves did NOT happen
   * — « no access is granted », « no mail is sent ». A first-class negative outcome,
   * kept apart from writes so the use case shows "no X" instead of a blank.
   */
  readonly absences?: readonly OutboundEffect[];
  /**
   * A dependency mocked in `succeedsWith` or with a business answer (a 4xx) is known but its failure untested; in
   * `unavailable`/`fails`/a 5xx it is tested.
   */
  readonly dependencies: readonly Dependency[];
  /**
   * Steps matching an enriched (semantic) definition, and the scenario's total
   * step count. A low ratio signals a scenario whose semantics are still thin.
   * Optional so test factories need not restate them; buildModels always sets both.
   */
  readonly semanticSteps?: number;
  readonly steps?: number;
  /** The scenario's steps as written, each flagged semantic (matched a definition) or not. */
  readonly gherkin?: readonly GherkinStep[];
}

/** The roles, the scope, the business facts and the authentication state a scenario gives one actor type. */
export interface ActorSetting {
  readonly actor: string;
  /** Set by `Given.ActorHasRoles`, otherwise the actor's default roles. Sorted, never interpreted. */
  readonly roles: readonly string[];
  /** Tells a 403 caused by a role set on purpose from a business 403 under the nominal role. */
  readonly rolesExplicit: boolean;
  /** The scopes `Given.ActorHasAccessToScope` grants the actor. */
  readonly access: readonly string[];
  /** Business preconditions set by `Given.ActorHasProperty`: a named context, never a reason for a refusal. */
  readonly facts: readonly string[];
  /** Kept apart from the roles: authentication belongs to the request (401), a role to the actor (403). */
  readonly authentications: readonly string[];
}

/** The context an actor acts in: their own setting, and the scope the resources sit in. */
export interface ActorContext extends Omit<ActorSetting, 'actor'> {
  /** Kept apart from `access`: the actor's perimeter and the place of a resource read as different labels. */
  readonly resourceScope: readonly string[];
  /** A 403 under an explicit scope that never succeeds is a scope refusal. */
  readonly scopeExplicit: boolean;
}

const NOTHING_SET: Omit<ActorSetting, 'actor'> = { roles: [], rolesExplicit: false, access: [], facts: [], authentications: [] };

export function actorContextOf(model: Pick<ScenarioModel, 'actorSettings' | 'resourceScope' | 'resourceScopeExplicit'>, actor: string): ActorContext {
  const setting: Omit<ActorSetting, 'actor'> = model.actorSettings.find((candidate) => candidate.actor === actor) ?? NOTHING_SET;
  return {
    roles: setting.roles,
    rolesExplicit: setting.rolesExplicit,
    access: setting.access,
    facts: setting.facts,
    authentications: setting.authentications,
    resourceScope: model.resourceScope,
    scopeExplicit: setting.access.length > 0 || model.resourceScopeExplicit,
  };
}

/** A step as written in the .feature, with its narrative role and whether it carries meaning. */
export interface Performance {
  readonly actor: string;
  readonly action: string;
}

/**
 * Who did what in the scenario. An actor named elsewhere — the recipient of a notification in a Then —
 * did not perform the action; a hand-built model without `performances` crosses all.
 */
export function performancesOf(model: Pick<ScenarioModel, 'actors' | 'actions' | 'performances'>): readonly Performance[] {
  return model.performances ?? model.actors.flatMap((actor) => model.actions.map((action) => ({ actor, action })));
}

/**
 * The actors who play the scenario's use case start it, and they alone: one the Background names, or the recipient
 * of a notification, plays nothing. Where no one plays, the event received does, whoever opened the page before it.
 * A scenario of gestures alone, which plays no use case, is started by the actors it names.
 */
export function startedByOf(model: Pick<ScenarioModel, 'actors' | 'actions' | 'performances' | 'events'>): StartedBy | undefined {
  const playing = [...new Set(performancesOf(model).map((performance) => performance.actor))];
  if (playing.length > 0) return { actors: playing };
  const received = model.events?.[0];
  if (received !== undefined) return { event: received };
  return model.actors.length > 0 ? { actors: model.actors } : undefined;
}

/** A scenario that keeps a step no semantic phrase plays: its former steps are invisible to the analysis. */
export function isInherited(model: ScenarioModel): boolean {
  return (model.semanticSteps ?? 0) < (model.steps ?? 0);
}

export interface GherkinStep {
  readonly text: string;
  /** Absent from a model an older release froze. */
  readonly line?: number;
  readonly role: string | undefined;
  /** As written in the file; absent from a model frozen before d15. */
  readonly keyword?: string;
  readonly semantic: boolean;
  /** The primitive of a semantic step (`Fact`, `HttpStatus`…): what a mutation by kind of step selects. */
  readonly operation?: SemanticOperation;
  /** The use case constant its body performs, when it plays one. */
  readonly performs?: string;
  /** A `Then.UI.AccessDenied`: the scenario expects its use case refused. */
  readonly expectsRefusal?: true;
  /** A `Then.UI.BusinessRefusal`: the scenario declares its use case played to a refusal on business grounds. */
  readonly businessRefusal?: true;
  readonly systems?: readonly GherkinSystem[];
  /** The pattern of the definition it plays, semantic or not, as written in the steps; none when no definition matches. */
  readonly pattern?: string;
  /** The step's ways of doing, when it declares several: its pattern, the default way first. */
  readonly ways?: StepWays;
  /** Played by its `.forLegacyScenarios` body, the scenario keeping a non-semantic step. */
  readonly legacy?: true;
}

/** A step that can be done several ways — the default first, then its `.via`. */
export interface StepWays {
  readonly step: string;
  readonly ways: readonly string[];
}

/** A system a step designates: what links the narrative to the evidence. */
export interface GherkinSystem {
  /**
   * The runtime key matched against payloads: `inventory:reservations:reserveStock`, `mail:outbox`, `db:shipping.shipment`,
   * or the raw identifier of a dependency the analysis did not resolve.
   */
  readonly key: string;
  readonly family?: string;
  /** A verified absence (`none()`): crossed-out icon, no payload. */
  readonly absent?: boolean;
  /** A state its callback read: named, not measured, so removing the check leaves nothing unasserted. */
  readonly mentioned?: boolean;
  /** On a Then, whether its verb proves a change or reads a state: only a change says the use case acted. */
  readonly reading?: 'change' | 'state';
  /** The table, the key or the store a mentioned system was read in, named as a run names it (`storage:shop.cart`). */
  readonly reads?: string;
  /** For a slice, the key of the whole table it cuts: a check of that table covers this one, never the reverse. */
  readonly table?: string;
}

export interface Dependency {
  /** The operation as written: `catalog.readProduct`, `mailbox`. */
  readonly name: string;
  /** The resolved system, by which dependencies are grouped. */
  readonly system: string;
  readonly failing: boolean;
  readonly description?: string;
  readonly family?: string;
  /** The runtime name of its stub (`system:operation`), when the analysis resolved it: what the journal of the act counts. */
  readonly key?: string;
  /** Whether the operation reads or writes, as its declaration says. */
  readonly kind?: OperationKind;
  /** The tables of a database the scenario prepares (`shippingDb.tables.shipment` → `shipment`). */
  readonly tables?: readonly string[];
  /** Read, written, or both; absent when no declaration qualifies it. */
  readonly role?: DependencyRole;
  readonly outage?: OutageState;
  readonly unmocked?: true;
}

export interface OutboundEffect {
  readonly system: string;
  /** The operation's description, or the family's label. */
  readonly label: string;
  readonly family: string;
  readonly icon: string;
  /**
   * Absent for a write named at the family level (a whole mailbox). `${system}:${operation}` is the name of the journal
   * the run measured, which links an output tile to its payload.
   */
  readonly operation?: string;
}

/** An internal state change (database, cache): not a third-party write, but an effect of the use case. */
export interface StateEffect {
  readonly system: string;
  /** The slice written: `shipment.created`. */
  readonly label: string;
  readonly family: string;
  readonly icon: string;
  /**
   * The runtime observable name, `db:shipping.shipment.created`, which links the tile to its measured payload.
   * State names are joined by `.`, not `:` like operations.
   */
  readonly key: string;
}

/**
 * The corpus's semantic model, rebuilt without running anything. Steps covered by plain definitions bring nothing and
 * hinder nothing, which lets a corpus enrich its definitions a few at a time.
 */
export function buildModels(
  declarations: readonly ResolvedDeclaration[],
  occurrences: readonly StepOccurrence[],
  parameterTypes: readonly ParameterTypeDeclaration[] = [],
  actorTypes: readonly string[] = [],
  actions: readonly ActionDeclaration[] = [],
  operations: readonly OperationDeclarationInfo[] = [],
  bindings: readonly OperationBinding[] = [],
  families: readonly SystemFamily[] = [],
  defaultRoles: ReadonlyMap<string, readonly string[]> = new Map(),
  properties: readonly ActorPropertyDeclaration[] = [],
  events: readonly EventDeclaration[] = [],
): ScenarioModel[] {
  const semantic = declarations.filter((declaration) => declaration.operation !== undefined);
  const matcher = StepMatcher.shared(parameterTypes, actorTypes);
  const corpus: CorpusReading = {
    declarations,
    semantic,
    matcher,
    legacyScenarios: scenariosWithPlainSteps(occurrences, semantic, matcher),
    resolver: new SystemResolver(operations, bindings, families),
    names: {
      actions,
      actionByName: new Map(actions.map((action) => [action.name, action])),
      factByRef: new Map(properties.map((property) => [property.name, property.label])),
      eventByRef: new Map(events.map((event) => [event.name, event.id])),
    },
  };
  const models = new Map<string, ModelInProgress>();
  for (const occurrence of occurrences) {
    const model = models.get(occurrence.key) ?? startedModel(occurrence);
    models.set(occurrence.key, model);
    const step = matchedStep(occurrence, corpus);
    const stepSystems = pushedGherkinStep(model, occurrence, step);
    if (step.dependencies !== undefined) recordStubbedDependencies(model, corpus.resolver, step.dependencies, stepSystems);
    if (step.semantic !== undefined) recordSemanticStep(model, occurrence, step.semantic, corpus, stepSystems);
  }
  return [...models.values()].map((model) => freeze(model, defaultRoles));
}

/** What the corpus declares, read once for all its steps. */
interface CorpusReading {
  readonly declarations: readonly ResolvedDeclaration[];
  readonly semantic: readonly ResolvedDeclaration[];
  readonly matcher: StepMatcher;
  readonly legacyScenarios: ReadonlySet<string>;
  readonly resolver: SystemResolver;
  readonly names: CorpusNames;
}

interface MatchedStep {
  readonly declaration: ResolvedDeclaration | undefined;
  readonly pattern: string | undefined;
  /** Set when the step plays its semantic definition: not a regex, not a former body. */
  readonly semantic: SemanticDeclaration | undefined;
  readonly legacy: ResolvedDeclaration['legacy'];
  readonly dependencies: ResolvedDeclaration['deps'];
}

function matchedStep(occurrence: StepOccurrence, { declarations, semantic, matcher, legacyScenarios, resolver }: CorpusReading): MatchedStep {
  // A plain definition may mock dependencies too, hence a search apart from the semantic one.
  const withDeps = declarations.filter(mocks).find((candidate) => matcher.matches(occurrence.text, candidate.pattern));
  const declaration = semantic.find((candidate) => matcher.matches(occurrence.text, candidate.pattern));
  // In a scenario that keeps a plain step, the former body plays, and it carries no meaning.
  const legacy = legacyScenarios.has(occurrence.key) ? declaration?.legacy : undefined;
  const played = declaration !== undefined && legacy === undefined && isExpression(declaration) ? declaration : undefined;
  const dependencies = legacy?.deps ?? (withDeps && countedMocksOf(withDeps, resolver));
  const written = declaration ?? declarations.find((candidate) => matcher.matches(occurrence.text, candidate.pattern));
  return { declaration, pattern: written?.source, semantic: played, legacy, dependencies };
}

type SemanticDeclaration = ResolvedDeclaration & { readonly pattern: Exclude<StepPattern, RegExp> };

// A semantic definition is a Cucumber Expression; operations refuse regexes.
function isExpression(declaration: ResolvedDeclaration): declaration is SemanticDeclaration {
  return !(declaration.pattern instanceof RegExp);
}

/** The step as the scenario reads it, counted; the systems it touches are filled in place afterwards. */
function pushedGherkinStep(model: ModelInProgress, occurrence: StepOccurrence, { declaration, pattern, semantic, legacy }: MatchedStep): GherkinSystem[] {
  model.steps += 1;
  const stepSystems: GherkinSystem[] = [];
  const ways: StepWays | undefined =
    declaration?.defaultWay !== undefined && declaration.ways !== undefined ? { step: declaration.source, ways: [declaration.defaultWay, ...declaration.ways] } : undefined;
  model.gherkin.push({
    text: occurrence.text,
    line: occurrence.line,
    role: occurrence.role,
    ...(occurrence.keyword === undefined ? {} : { keyword: occurrence.keyword }),
    semantic: semantic !== undefined,
    ...(semantic === undefined ? {} : { operation: semantic.operation }),
    ...(declaration?.performs === undefined ? {} : { performs: declaration.performs }),
    ...(declaration?.expectsRefusal === true ? { expectsRefusal: true } : {}),
    ...(declaration?.businessRefusal === true ? { businessRefusal: true } : {}),
    systems: stepSystems,
    ...(pattern === undefined ? {} : { pattern }),
    ...(ways ? { ways } : {}),
    ...(legacy ? { legacy: true } : {}),
  });
  return stepSystems;
}

function recordSemanticStep(model: ModelInProgress, occurrence: StepOccurrence, declaration: SemanticDeclaration, corpus: CorpusReading, stepSystems: GherkinSystem[]): void {
  model.semanticSteps += 1;
  const slots = phraseSlots(declaration.pattern);
  const values = corpus.matcher.match(occurrence.text, declaration.pattern)?.values ?? [];
  const facts = extractFacts(slots, values, (typeName) => corpus.matcher.isActorType(typeName), declaration.performer);
  const reading: SemanticReading = { declaration, occurrence, slots, values, facts };
  recordPlayedAction(model, reading, corpus.names);
  if (declaration.operation !== undefined) OPERATION_RECORDERS[declaration.operation]?.(model, reading, corpus.names);
  recordObservations({ model, resolver: corpus.resolver, declaration, role: occurrence.role, stepSystems });
}
