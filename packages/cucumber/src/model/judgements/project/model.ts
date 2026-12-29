import type { Adapters } from '@semantic-cucumber/system/adapters';
import type { ActorKind } from '../../../analysis/declarations/actor-kinds';
import type { HttpRoute } from '../../../analysis/declarations/actions';
import type { EventDeclaration } from '../../../analysis/declarations/events';
import type { SystemFamily } from '../../../analysis/declarations/families';
import type { ApiSystem } from '../../../analysis/phrases/operations';
import { FeatureDomains, NO_DOMAIN, type OrphanDomain } from '../../../analysis/sources/feature-domains';
import type { HttpAccess, OutcomeKind } from '../../../vocabulary/outcome-kind';
import { branchesPlayedThrough, buildBranches, type Branch } from '../../branches';
import type { CheckResult } from '../../check';
import type { DependencyRole } from '../../dependencies/dependency-role';
import { withOutagesMet } from '../../dependencies/dependency-outage';
import { withUnmockedQueries } from '../../dependencies/unmocked-dependency';
import type { EventCaseKind } from '../../events/event-kind';
import type { PageEntry } from '../../facts/project/pages';
import type { ScenarioEntry } from '../../facts/project/scenarios';
import { withDraftRequests } from '../../facts/run/draft-requests';
import { referenceKeyOf, type Execution, type ScenarioRun } from '../../facts/run/execution';
import { fedEventsOf, type FedEvent } from '../../facts/run/fed-events';
import { rawRequestsOf, type RawRequestEntry } from '../../facts/run/raw-requests';
import { modelSystemsOf } from './coverage/declared-systems';
import { isInherited, type OutboundEffect, type ScenarioModel, type StateEffect } from '../../scenario-model';
import type { CaseProof } from './cases/case-proof';
import { readScenarioScopes, scopeFindingsOf, type ScenarioScope, type ScopeFinding } from './cases/scope-reading';
import { UseCaseChecklists } from './cases/use-case-checklists';
import type { ActionCoverage } from './coverage/action-coverage';
import { frontFactsOf } from './front-facts';
import type { DomainCoverage, HttpCoverage } from './coverage/http-coverage';
import { routeCoverageReader } from './coverage/route-coverages';
import { wayCoverage, type WayCoverage } from './coverage/way-coverage';
import { EmittedSignals } from './emitted-signals';
import { buildExecutionModel } from './run/execution-model';
import { buildMatrix } from './matrix';
import { judgeScenarios, type Incompleteness, type JudgedCorpus } from './migration/incomplete-scenarios';
import { isFrontCorpus } from './front-facet';
import { playsSeveralActs } from '../../acts';
import { scenarioListsOf, type ScenarioOfSeveralActs } from './migration/scenarios-of-one-act';
import { buildQuality, type Quality } from './migration/quality';
import { buildOutbound } from './outbound';
import { buildStateChangesByAct, keepsStateChangeOn } from './use-cases/state-changes-by-act';
import { playedPartOf, type PlayedPart } from './run/played-part';
import { reportRunsOf, type RunsOf } from './run/run-reading';
import { buildScenarioEntries } from './scenario-entries';
import { inventoryOf, unsoughtRoutesOf, type RouteReading } from './route-reading';
import { buildSynthesis, type Synthesis } from './synthesis';
import { buildActionEntries } from './use-cases/action-entries';
import { UseCaseIndex, incomingRoutesOf } from './use-cases/use-case-index';

/**
 * The report's data contract: one entry per action, its scenarios nested as proof. It renders nothing; the views read
 * it without ever querying the corpus again. `right.reason` waits for the relational scope state, and `effect.tested`
 * knows only what was observed.
 */
export interface ReportModel {
  readonly project: string | null;
  /** How the domains are cut: by the folders of features/, flat when it has none; the folders of semantics/ it has not. */
  readonly featureDomains: { readonly flat: boolean; readonly names: readonly string[]; readonly orphans: readonly OrphanDomain[]; readonly withoutUseCase?: ReturnType<UseCaseIndex['domainsWithoutUseCase']> };
  readonly corpus: CorpusHealth;
  readonly systems: readonly SystemCoverage[];
  /**
   * The family declared for each system that keeps a state: a database, a cache, what a browser keeps. Apart from
   * `systems`, which lists what the suite writes to and which the console counts as measured or not.
   */
  readonly stateSystems: readonly StateSystem[];
  readonly actions: readonly ActionEntry[];
  /** The requests scenarios make without a use case; absent from a model frozen before d09, its actions holding them. */
  readonly rawRequests?: readonly RawRequestEntry[];
  readonly events: readonly EventEntry[];
  /** The event ids this service emitted, read from the run: empty in pure analysis. */
  readonly emittedEvents: readonly string[];
  /** What the run's steps sent to the service, any step: what it receives beside the declared events, for the map. */
  readonly fedEvents?: readonly FedEvent[];
  readonly synthesis: Synthesis;
  /** Every scenario of the suite, one of several acts with them: the run's verdict and what it played, the totals, every list to open one. */
  readonly scenarios: readonly ScenarioEntry[];
  /** The scenarios of one act at most: what a use case's cases, dependencies, effects and lists, and the migration, read. */
  readonly scenariosWithOneAct: readonly ScenarioEntry[];
  /** The others, played, judged incomplete and counted in the run's verdict; the Box gives way to their acts. */
  readonly scenariosOfSeveralActs: readonly ScenarioOfSeveralActs[];
  readonly actorKinds: Readonly<Record<string, ActorKind>>;
  /** Null without a source of routes. */
  readonly http: HttpCoverage | null;
  /** Reconciled by tag; null without a source of routes. */
  readonly domainCoverage: DomainCoverage | null;
  /** The coverage counted on the use cases played, after a run of part of the suite; absent after a run of the whole suite. */
  readonly playedPart?: PlayedPart;
  /** Semantic quality of the tests — the migration level, global and per domain. */
  readonly quality: Quality;
  readonly apis: readonly ApiSystem[];
  /** What actually happened at run time, when a run fed the report. Null in pure analysis. */
  readonly execution: Execution | null;
  /** What keeps each scenario from being fully semantic. */
  readonly incompleteness: Incompleteness;
  /** Outbound writes no single act carries: counted rather than hidden. */
  readonly ambiguousWrites: number;
  /** The front pages the corpus declares, each with the scenarios that went through it — empty on a back corpus. */
  readonly pages: readonly PageEntry[];
  readonly routesUnsought?: true;
  /** What the user could do on each page, and what the tests did — null without a run of a front. */
  readonly actionCoverage: ActionCoverage | null;
  /** Each step with several ways of doing, and the runs that proved each — empty without `.via`. */
  readonly ways: readonly WayCoverage[];
  /** The leaks and unjudged successes the runs showed against the declared scopes. */
  readonly scopeFindings: readonly ScopeFinding[];
}

export interface EventEntry {
  /** The name in the report and the `type` on the wire. */
  readonly id: string;
  readonly topic: string;
  readonly bus?: string;
  /** '—' outside the folder convention. */
  readonly domain: string;
  /** Who publishes it (`semantics/messages/<producer>.ts`); absent when an action declares it, or from an older model. */
  readonly producer?: string;
  readonly scenarios: number;
  /** Effects, states and absences those scenarios observe, deduplicated. */
  readonly reactions: readonly string[];
  /** The use cases it triggers; their cases are theirs, never counted again here. */
  readonly useCases: readonly string[];
  readonly covered: boolean;
}

/** Mirror of `CaseEntry`, without the HTTP codes an event has no use for. */
export interface EventCaseEntry {
  readonly kind: EventCaseKind;
  readonly expected: boolean;
  /** Proven by the run when there is one, written by a scenario otherwise. */
  readonly covered: boolean;
  /** A scenario of the suite targets it, played or not; absent from an older model. */
  readonly written?: boolean;
  /** Where the case stands against the run; absent without a run. */
  readonly proof?: CaseProof;
  readonly scenarios: number;
}

export interface CorpusHealth {
  readonly features: number;
  readonly scenarios: number;
  readonly actions: number;
  /** Scenarios yielding neither actor nor action: the model sees nothing in them. */
  readonly scenariosWithoutModel: number;
  /** Scenarios that keep a non-semantic step: what they call or check, the analysis cannot see. */
  readonly inheritedScenarios: number;
  /** Actions still a raw HTTP verb, without a business name. */
  readonly unnamedActions: number;
  /** The use cases declared, without the actions a classic When suggests; absent from an older model. */
  readonly useCases?: number;
}

export interface StateSystem {
  readonly name: string;
  readonly family: string;
}

export interface SystemCoverage {
  readonly name: string;
  readonly family: string;
  /** False: declared but never measured. Says nothing of what is not declared. */
  readonly observed: boolean;
}

export interface ActionEntry {
  readonly name: string;
  /** Null when the sentence names none: a raw verb. */
  readonly constant: string | null;
  readonly domain: string;
  readonly branches: readonly Branch[];
  readonly rights: readonly Right[];
  /** Purely observed: « under this context, this code », never « this role allows ». */
  readonly contexts: readonly PermissionContext[];
  readonly effects: readonly ReportEffect[];
  /** The changes of its own states its scenarios check; absent from a model frozen before. */
  readonly stateChanges?: readonly StateEffect[];
  /** Expected cases, plus the observed ones outside the checklist. */
  readonly cases: readonly CaseEntry[];
  /** The checklist of its message entry, when a message triggers it: scenarios that trigger it, classified. */
  readonly eventCases?: readonly EventCaseEntry[];
  readonly uiCases?: readonly import('./cases/ui-checklists').UiCaseEntry[];
  /** The pages the execs of a use case of the screen open, as the constants they name. */
  readonly openedPages?: readonly string[];
  /** Empty when nothing is mocked: the « dependency down » row then has no meaning. */
  readonly dependencies: readonly ActionDependency[];
  /** The access the action declares; absent when undeclared, the route then being `restricted`. */
  readonly access?: HttpAccess;
  /** The HTTP routes that trigger it, one per trigger: what another service's call reaches. Absent when none. */
  readonly routes?: readonly HttpRoute[];
  /** What the run says against the declared access, as a question to the team; absent when nothing does. */
  readonly accessSignal?: AccessSignal;
  /** The trigger the signal was seen on, when several endpoints serve the use case: its name and routes. */
  readonly accessTrigger?: { readonly name: string; readonly routes: readonly string[] };
  /** Every route of it only reads: what it lets out of someone else's resource is its response, not a change. Absent in a snapshot written before. */
  readonly readOnly?: boolean;
}

/**
 * - `unauthenticatedOnPublic`: a route declared public answered 401, so it does want a token.
 * - `openWithoutToken`: a route declared authenticated answered a caller without a token: a leak
 *   certain, the declaration saying it wants one; or a route whose access the analysis could not read.
 * - `forbiddenOnAuthenticated`: a route declared authenticated refused a signed-in caller (a 403, or another case
 *   proving a refusal), so it asks for a right: `restricted`. A role given in a scenario proves nothing of it.
 */
export type AccessSignal = 'unauthenticatedOnPublic' | 'openWithoutToken' | 'forbiddenOnAuthenticated';

/** At the grain of the system, that of an outage: when a third party falls, all its operations fall. */
export interface ActionDependency {
  readonly system: string;
  readonly family: string;
  readonly failureTested: boolean;
  readonly failurePosed?: 'missed' | 'unverified';
  /** Called during an event by every scenario, with no Then after the event checking it: another handler may have called it. */
  readonly failureSuggested?: true;
  readonly ops: readonly string[];
  /** Read, written, or both over the action's scenarios; absent when no declaration qualifies it. */
  readonly role?: DependencyRole;
}

/** An expected case not covered is « not tested »: a hole to fill, not an impossibility. */
export interface CaseEntry {
  readonly kind: OutcomeKind;
  readonly expected: boolean;
  /** Proven by the run when there is one, written by a scenario otherwise. */
  readonly covered: boolean;
  /** A scenario of the suite targets it, played or not; absent from an older model. */
  readonly written?: boolean;
  /** Where the case stands against the run; absent without a run. */
  readonly proof?: CaseProof;
  /** Not played only because its scenarios ran through other ways than these: the plan of the ways, not the stack. */
  readonly notPlayedThrough?: readonly string[];
  /** False when the case cannot happen for this action — a list has no 404. Out of every count. */
  readonly applies: boolean;
  /** The exact codes observed, never presumed. */
  readonly outcomes: readonly string[];
  readonly facts: readonly string[];
  /** Apart from `facts`, so that a 401 case carries its auth context rather than a generic fact. */
  readonly authentications: readonly string[];
  readonly scenarios: number;
  /** The trigger whose checklist it belongs to, when several endpoints serve the use case. */
  readonly trigger?: string;
  /** That trigger's routes, `POST /api/orders`: a question about the case says which entry it is about. */
  readonly triggerRoutes?: readonly string[];
}

/**
 * `generic`: observed at the level of the system (a mail leaves, unnamed) rather than of a typed operation. Both
 * coexist until the corpus has migrated; the view keeps the generic one, starred, as left to type.
 */
export interface ReportEffect extends OutboundEffect {
  readonly generic: boolean;
}

/**
 * Derived from the observed codes alone. Never yes/no: an action no scenario plays for this actor is unknown, not
 * forbidden. `refused` covers a 404 out of the declared scope.
 */
export interface Right {
  readonly actor: string;
  /**
   * `inconclusive`: answered only by codes that prove no right, a 400, a 409, a 5xx. `unproven`: written by scenarios
   * the run failed or did not play, none of the actor's passing, so that what they expect is never read as a fact.
   */
  readonly grant: 'allowed' | 'refused' | 'possibleLeak' | 'neutralised' | 'unmeasured' | 'inconclusive' | 'unproven' | 'unknown';
  /** `role` and `scope` stay null until the scope state is set: a bare 403 does not say which is missing. */
  readonly reason: 'auth' | 'role' | 'scope' | null;
  readonly expected?: ExpectedGrant<Right>;
  readonly unproven?: UnprovenReason;
  readonly notPlayedThrough?: readonly string[];
  /** Beside `allowed`, on a screen: the refusals the same actor was proven to meet, which no context of a screen carries. */
  readonly refusedElsewhere?: readonly ProvenRefusal[];
}

export interface ProvenRefusal {
  readonly code: string;
  readonly reason: ContextOutcome['reason'];
}

/** Why no run proved what a scenario writes, in the order and the words of the cases. */
export type UnprovenReason = 'failed' | 'outageNeverMet' | 'notPlayedThrough' | 'notPlayed';

export type ExpectedGrant<Of extends { readonly grant: string; readonly reason: unknown }> = {
  readonly grant: Exclude<Of['grant'], 'unproven' | 'unknown'>;
  readonly reason: Of['reason'];
};

/**
 * `refused` names `role` or `scope` only when that explicit context never succeeds the action, one or the other, never
 * both; null otherwise (the resource's state, a business rule). A success is never tagged with a reason.
 */
export interface ContextOutcome {
  readonly code: string;
  readonly grant: 'allowed' | 'refused' | 'possibleLeak' | 'neutralised' | 'unmeasured' | 'inconclusive' | 'unproven';
  readonly reason: 'auth' | 'role' | 'scope' | null;
  readonly expected?: ExpectedGrant<ContextOutcome>;
  readonly unproven?: UnprovenReason;
  readonly notPlayedThrough?: readonly string[];
}

/**
 * `roles`, `access` and `resourceScope` are opaque sets, never split. `rolesExplicit` / `scopeExplicit` tell a context
 * set by `ActorHasRoles`, `ActorHasAccessToScope`, `ResourceInScope` from the default.
 */
export interface PermissionContext {
  /** The type of actor: two types under one role may be answered apart, and the row must not blend them. */
  readonly actor: string;
  readonly roles: readonly string[];
  readonly access: readonly string[];
  readonly resourceScope: readonly string[];
  readonly rolesExplicit: boolean;
  readonly scopeExplicit: boolean;
  /** In or out of the declared scope, as the runs judged it — absent when nothing was judged. */
  readonly scopeRelation?: 'inScope' | 'outOfScope';
  readonly outcomes: readonly ContextOutcome[];
  readonly scenarios: number;
}


/** What the report reads of the analysis. */
export type AnalysisFacts = Pick<CheckResult, 'featureFiles' | 'models' | 'actions' | 'events' | 'families' | 'actorKinds' | 'apis' | 'pages' | 'orphanDomains' | 'unmatched'>;

/** What the report reads beside the analysis: each part absent in pure analysis. */
export interface ReportModelOptions {
  /** The routes the service exposes: the HTTP coverage and the domains' routes. */
  readonly http?: RouteReading;
  /** The runs of every stack played. */
  readonly runs?: readonly ScenarioRun[];
  /** The name of its package, which names the domain of a suite without folders. */
  readonly project?: string;
  /** The name the project chose to be shown under. */
  readonly shownName?: string;
  readonly replayAssets?: Adapters.ReplayAssets;
}

export function buildReportModel(checked: AnalysisFacts, { http: reading, runs, project, shownName, replayAssets }: ReportModelOptions = {}): ReportModel {
  const http = inventoryOf(reading);
  const families = checked.families ?? [];
  const reportRuns = reportRunsOf(runs);
  const execution = reportRuns.reference;
  const result = withRunReadingsOf(checked, families, reportRuns.runsOf);
  const corpus = { front: isFrontCorpus(result.pages ?? []) };
  // Every list, coverage and statistic reads the scenarios of one act: the acts of the others mix.
  const counted = countedAnalysis(result, corpus);
  const countedExecution = execution === undefined ? undefined : runsOfScenarios(execution, counted.models);
  const matrix = buildMatrix(counted.models);
  const featureDomains = featureDomainsOf(result, project);
  const index = new UseCaseIndex(result.actions, matrix.actions, featureDomains.folders());
  const played = counted.models.filter((model) => model.actions.length > 0);
  const scopes = readScenarioScopes(played, reportRuns.runsOf, (action) => index.isRead(action));
  const relationOf = (key: string) => judgedRelation(scopes.get(key));
  const branches = buildBranches(counted.models, relationOf);
  const outbound = buildOutbound(result.models, corpus);
  const checklists = new UseCaseChecklists(counted.models, index, scopes, reportRuns.runsOf);
  const rawRequests = rawRequestsOf(index.names.filter((name) => index.isRawRequest(name)), counted.models, http?.routes ?? []);
  const judgement = { models: counted.models, index, checklists, branches, branchesThrough: branchesPlayedThrough(counted.models, relationOf), outbound, stateChanges: buildStateChangesByAct(result.models, corpus, keepsStateChangeOn(families)), families, runs: reportRuns, actorKinds: result.actorKinds };
  const actions = buildActionEntries(judgement);
  const events = buildEvents(result.events ?? [], counted.models, result.actions);
  const signals = new EmittedSignals(families);
  const pageDeclarations = result.pages ?? [];
  const everyScenario = buildScenarioEntries({ models: result.models, featureDomains, runs: execution ?? [], signals, pages: pageDeclarations, scopes, accessByName: index.accessByName, casesWithoutStatusCodeOf: (model) => checklists.casesWithoutStatusCodeOf(model, result.actorKinds ?? {}), runsOf: reportRuns.runsOf });
  const { scenarios, scenariosWithOneAct, scenariosOfSeveralActs } = scenarioListsOf(everyScenario, result.models, counted.models, corpus);
  const coverageOn = (stackRuns: readonly ScenarioRun[]) => checklists.coverageOn(stackRuns, result.actorKinds);
  const executionModel = buildExecutionModel({ runs: reportRuns, scenarios: everyScenario, apis: result.apis ?? [], project: shownName ?? project ?? null, replayAssets, coverageOn });
  const routes = routeCoverageReader(http, { counted, index, featureDomains, runs: runsOfScenarios(runs ?? [], counted.models), execution: countedExecution });
  const fedEvents = fedEventsOf(execution ?? [], new Set((result.events ?? []).map((event) => event.id)));

  return {
    project: shownName ?? project ?? null,
    corpus: corpusHealthOf(result, matrix.unmapped, index.names.length, rawRequests.length, actions),
    ...modelSystemsOf(counted.models, families),
    actions,
    rawRequests,
    events,
    emittedEvents: signals.emittedEventsOf(execution ?? []),
    ...(fedEvents.length === 0 ? {} : { fedEvents }),
    synthesis: buildSynthesis(actions, scenariosWithOneAct, events),
    scenarios,
    scenariosWithOneAct,
    scenariosOfSeveralActs,
    actorKinds: result.actorKinds,
    ...routes.whole,
    ...playedPartOf(executionModel, { models: counted.models, execution: countedExecution, actions, scenariosWithOneAct, events, whole: routes.whole, routesOf: routes.ofUseCases }),
    quality: buildQuality(scenariosWithOneAct, result.actorKinds, corpus),
    apis: result.apis ?? [],
    execution: executionModel,
    incompleteness: incompletenessOf(result, executionModel, corpus),
    ways: wayCoverage(scenarios, executionModel),
    scopeFindings: scopeFindingsOf(played, scopes),
    featureDomains: { flat: featureDomains.flat, names: featureDomains.names(), orphans: result.orphanDomains ?? [], withoutUseCase: index.domainsWithoutUseCase(featureDomains.names(), scenariosWithOneAct) },
    ambiguousWrites: outbound.ambiguous.length,
    ...frontFactsOf(pageDeclarations, everyScenario, execution ?? []),
    ...unsoughtRoutesOf(reading),
  };
}

function countedAnalysis(result: AnalysisFacts, corpus: JudgedCorpus): AnalysisFacts {
  return { ...result, models: result.models.filter((model) => !playsSeveralActs(model, corpus)) };
}

/** The runs of these scenarios, their ways of doing included. */
function runsOfScenarios(runs: readonly ScenarioRun[], models: readonly ScenarioModel[]): ScenarioRun[] {
  const keys = new Set(models.map((model) => model.key));
  return runs.filter((run) => keys.has(referenceKeyOf(run)));
}

function withRunReadingsOf(checked: AnalysisFacts, families: readonly SystemFamily[], runsOf: RunsOf): AnalysisFacts {
  const isOutbound = (system: string): boolean => families.some((family) => family.system === system && family.outbound);
  const read = (model: ScenarioModel, runs = runsOf([model])): ScenarioModel => withUnmockedQueries(withOutagesMet(model, runs, checked.apis ?? [], isOutbound), runs, checked.apis ?? [], isOutbound);
  return { ...checked, models: checked.models.map((model) => read(model)) };
}

function corpusHealthOf(result: AnalysisFacts, withoutModel: number, useCases: number, unnamed: number, actions: readonly ActionEntry[]): CorpusHealth {
  return {
    features: result.featureFiles,
    scenarios: result.models.length,
    actions: useCases,
    scenariosWithoutModel: withoutModel,
    inheritedScenarios: result.models.filter(isInherited).length,
    unnamedActions: unnamed,
    useCases: actions.filter((a) => a.constant !== null).length,
  };
}

function incompletenessOf(result: AnalysisFacts, execution: Execution | null, corpus: JudgedCorpus): Incompleteness {
  return withDraftRequests(
    judgeScenarios(
      result.models,
      (result.unmatched ?? []).map((step) => step.occurrence),
      result.actions.map((action) => action.description),
      execution?.byScenario,
      corpus,
      execution?.variants,
    ),
    execution?.byScenario,
    result.actions.map((action) => ({ description: action.description, routes: incomingRoutesOf(action) })),
  );
}

/** Only an in or out of scope relation splits a branch: an unjudged one says nothing of the state. */
function judgedRelation(scope: ScenarioScope | undefined): 'inScope' | 'outOfScope' | undefined {
  const kind = scope?.relation.kind;
  return kind === 'inScope' || kind === 'outOfScope' ? kind : undefined;
}

/** An event nothing receives stays listed, uncovered, rather than hidden. */
function buildEvents(events: readonly EventDeclaration[], models: readonly ScenarioModel[], useCases: CheckResult['actions']): EventEntry[] {
  return events.map((event) => {
    const received = models.filter((model) => (model.events ?? []).includes(event.id));
    const reactions = [
      ...new Set(
        received.flatMap((model) => [
          ...(model.writes ?? []).map((write) => write.label),
          ...(model.stateChanges ?? []).map((change) => change.label),
          ...(model.absences ?? []).map((absence) => absence.label),
        ]),
      ),
    ].sort();
    return {
      id: event.id,
      topic: event.topic,
      ...(event.bus === undefined ? {} : { bus: event.bus }),
      domain: event.domain ?? NO_DOMAIN,
      ...(event.producer === undefined ? {} : { producer: event.producer }),
      scenarios: received.length,
      reactions,
      useCases: useCases.filter((useCase) => useCase.message === event.name).map((useCase) => useCase.description).sort(),
      covered: received.length > 0,
    };
  });
}

function featureDomainsOf(result: AnalysisFacts, project: string | undefined): FeatureDomains {
  return new FeatureDomains([...new Set(result.models.map((model) => model.feature))], project ?? NO_DOMAIN);
}
