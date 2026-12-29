import { sayUnknownConfigurationKeysOnce } from './configuration/project/schema/configuration-notice';
import {
  After as cucumberAfter,
  AfterAll as cucumberAfterAll,
  AfterStep as cucumberAfterStep,
  Before as cucumberBefore,
  BeforeAll as cucumberBeforeAll,
  BeforeStep as cucumberBeforeStep,
  Given as cucumberGiven,
  Then as cucumberThen,
  When as cucumberWhen,
  supportCodeLibraryBuilder,
} from '@cucumber/cucumber';
import {
  Actor,
  HumanActor,
  AnonymousActor,
  SystemActor,
  CronActor,
  ConsumerActor,
  WebhookActor,
  ServiceActor,
} from './runtime/actors/actor';
import { FrontAnonymousActor, FrontHumanActor, refuseBackActorsOnAFront } from './runtime/actors/front-actors';
import { ActorTypeRegistry, type ActorConstructor, type ActorType } from './runtime/actors/actor-registry';
import { useHttp } from './runtime/systems/http-client';
import { offerHeldSystemsReader } from './runtime/systems/held-readers';
import { heldSystemsOfSuite } from './runtime/systems/held-systems';
import { beginScenarioTrace, endScenarioTrace } from './model/scenario-trace';
import { useSessionCapture } from './runtime/actors/authentication';
import { browserSessions } from './runtime/front/browser-session';
import { settleThePlayedPage } from './runtime/front/front-acts';
import { forgetTheScreen } from './runtime/front/screen-access';
import { pageLoading } from './runtime/front/browser-spans';
import { beforeMessagePublished, useMessageTransport } from './runtime/systems/event-transport';
import { resolveTransports } from './runtime/systems/transports';
import type { DeclaredInfra, Infra } from './runtime/systems/infra';
import { usePages, type AnyPage } from './runtime/front/pages';
import { openTheDrivers } from './runtime/systems/drivers-opening';
import { CurrentActors } from './runtime/actors/current-actors';
import { enteringActors } from './runtime/actors/actor-parameter';
import { compilingBeforeFinalize, lastRegistered, PhraseCompilation, type PhraseStep } from './runtime/steps/phrase-step';
import { chainedSlotTypes, cucumberSlotTypes, RESERVED_TYPE_NAMES } from './vocabulary/slots/slot-types';
import { ScenarioClock } from './vocabulary/time/scenario-clock';
import { scenarioTimeline } from './vocabulary/time/scenario-timeline';
import { instantNamedBy } from './vocabulary/table-cells/timestamp-cell';
import { builtInSlotTypes } from './vocabulary/slots/built-in-slot-types';
import { withKeywordOperations, type WithKeywordOperations } from './runtime/steps/semantic-operations';
import { wayDependencies } from './runtime/steps/ways';
import { legacyDependencies } from './runtime/steps/legacy';
import { useCaseTagDependencies } from './runtime/use-cases/use-case-tag-gate';
import { attachUiThens, type ThenUi } from './runtime/front/ui';
import { EffectRegistry } from './runtime/fact-checks/effects';
import { currentObservation } from './runtime/observation/current-observation';
import { executionLog } from './runtime/observation/execution-log';
import { installObservation, type ObservationDependencies } from './runtime/observation/install';
import { beforeEachScenarioFirstStep } from './runtime/steps/first-step';
import { installReplay } from './runtime/replay/install-replay';
import { StepReads, outcomePlan } from './runtime/replay/step-reads';
import { assertionEvidence } from './runtime/fact-checks/assertion-evidence';
import { endOfRunNoticesTakenOver, executionReportAttached } from './report/generation/end-of-run-notices';
import { outsideRunNotice } from './report/generation/outside-run-notice';
import { outsideRunGapsOf } from './model/judgements/project/run/gaps/outside-run-gaps';
import { BUS_SETTLE_BOUND_MS } from './runtime/observation/bus-settling';
import { unobservedLog } from './runtime/observation/closing/unobserved-log';
import { openScenarioChannels } from './runtime/systems/scenario-channels';
import { unobservedNoticesOf, unobservedOfRun } from './model/judgements/project/run/unobserved/unobserved-notices';
import { unmeasuredSystemsOf } from './runtime/observation/unmeasured';
import { observedRunsNotice } from './report/generation/observation-gaps';
import { identityOf } from './vocabulary/scenario-identity';
import { loggedRunsOf } from './entry-points/formatters/collected-runs';
import { effectsJudgementLog } from './runtime/observation/closing/effects-judgement-log';
import { unmockedQueriesLog } from './runtime/observation/closing/unmocked-queries-log';
import { declaredRoutesRefusal } from './vocabulary/mount-point-refusals';
import { mountPointsLoadingError } from './configuration/project/mount-point-messages';
import { installSutCallCapture, listenToOutgoingRequests, SutCallRecorder } from './runtime/observation/touches/sut-calls';
import { installSentMessageCapture, listenToSentMessages, SentMessageRecorder } from './runtime/observation/touches/sent-messages';
import { UNDECLARED_TABLES_NOTICE, WatchCost, formatWatchCost } from './runtime/observation/watch-cost';
import { UndeclaredTables } from './runtime/observation/undeclared/undeclared-tables';
import { UndeclaredCalls } from './runtime/observation/undeclared/undeclared-calls';
import { StaticMappings } from './runtime/observation/static-mappings';
import { observationNotice, StepObservation } from './runtime/observation/observed-steps';
import { ROW_LIMITS, sqlDatabases, TableTouches } from './runtime/observation/touches/table-touches';
import { CallTouches, MockTouches } from './runtime/observation/touches/api-touches';
import { BusTaps, MessageTouches } from './runtime/observation/touches/message-touches';
import { readRunVariables } from './configuration/project/run-variables';
import { loadRunConfig, mountPointsOf, projectTranslator } from './configuration/project/run-config';
import { useDeclaredSecretNames } from './configuration/project/secret-names';
import {
  ApiCalls,
  declaredMountPoints,
  useMountPoints,
  closeDeclaredViews,
  closeDrivers,
  declaredViews,
  unwiredViews,
  viewsBuiltLate,
  nextReadTurn,
  openBuses,
  settleBuses,
  forgetCaches,
  forgetStubbedQueries,
  isApiOperation,
  isPageJournal,
  replayCapture,
  resetDrivers,
  sqlDrivers,
  useWindow,
  useCellInstants,
  mockMappingIds,
  optionalHttpDriver,
  busDrivers,
  SYSTEM_VERSION,
  FrontInfra,
} from '@semantic-cucumber/system/internal';
import { REQUIRED_SYSTEM, systemVersionProblem } from './runtime/systems/system-version';
import { StepMatcher } from './analysis/phrases/matcher';
import { cucumberRegistry, registeredDefinitions, registeredParameterTypes, regexStepDefinitions, semanticPhrases, suiteParameterTypes } from './runtime/steps/cucumber-parameter-types';
import { describeSharedPhraseCollisions, sharedPhraseCollisions } from './analysis/phrases/shared-phrases';
import { describeArticleHints } from './analysis/checks/article-hint';
import { describeParameterTypeCoincidences, parameterTypeCoincidences, registryOwner } from './analysis/checks/parameter-type-coincidences';
import { attributedToCaller } from './support/caller-attribution';
import { SystemRegistry } from './runtime/systems/systems';
import { librarySlotTypes } from './runtime/actors/actor-slot-types';

/**
 * Cucumber's whole public surface, unchanged: a team changes one import line and nothing else moves. A partial
 * drop-in would be worse than none, the first missing import driving the user away. A test checks the parity. The
 * explicit exports below take precedence over this re-export.
 */
export * from '@cucumber/cucumber';
export type { Duration } from './vocabulary/time/duration';
export type { Instant, InstantBound } from './vocabulary/time/instant';
export { now } from './vocabulary/time/now';
export { ValueIs } from './vocabulary/expected-values/value-is';

// The step combinators, offered here so that a steps file imports only this package. `system` stays
// external to this bundle: they are its own functions, one instance, whatever the importer.
export { within, throughout, immediately } from '@semantic-cucumber/system';
export { once, type OnceShown } from './runtime/front/once';
export type { Within, Throughout, RecordedRequest, ReceivedCall, CompositeDelta, NamedPartsDelta } from '@semantic-cucumber/system';

// `Actor` stays internal: exported as a type (a constraint), never as a value, so it cannot be extended. A project
// extends a concrete kind: `HumanActor`, `SystemActor` or one of the triggers.
export type { Actor };
export type { UIActor } from './runtime/actors/actor-acts';
export type { HumanActor, SystemActor, CronActor, ConsumerActor, WebhookActor, ServiceActor };

// Typing `Actors.` lets autocompletion reveal the declarable kinds without knowing the class names.
/** The natures an actor of the project can have, and `create` for `Given.Actor`. */
export const Actors = {
  /** A person using the application. Extend it for each of your user types. */
  Human: HumanActor,
  /** A signed-out user, with no credentials. It cannot be extended. */
  Anonymous: AnonymousActor,
  /** A machine calling the API, when `Cron`, `Consumer`, `Webhook` and `Service` do not fit. */
  System: SystemActor,
  /** A machine triggered by a clock, such as a scheduled task. */
  Cron: CronActor,
  /** A machine triggered by a message of a broker or a stream. */
  Consumer: ConsumerActor,
  /** A third party calling back over HTTP. */
  Webhook: WebhookActor,
  /** Another service calling directly, within a request. */
  Service: ServiceActor,
  /**
   * What a `Given.Actor` callback returns:
   *
   * ```ts
   * Given.Actor('{actorName} is an {actorType}',
   *   ({ actorName, actorType }) => Actors.create(actorName, actorType));
   * ```
   *
   * The operation checks an actor was returned: otherwise a forgotten return would pass and the next step fail far
   * from its cause.
   */
  create: createActor,
} as const;
/** @internal Given to a project by the entry of the front. */
export const frontActors = { Human: FrontHumanActor, Anonymous: FrontAnonymousActor, create: createActor } as const;
export type { Credentials } from './runtime/actors/actor';
export type { MessageFactory, SessionCookie } from '@semantic-cucumber/system';
export type { Infra } from './runtime/systems/infra';
export {
  type HttpClient,
  type HttpResponse,
  type HttpResponseHeaders,
  type HttpMethod,
  type HttpRoute,
} from './runtime/systems/http-client';
export type { Ways } from './runtime/steps/ways';
export type { Legacy, LegacyCode } from './runtime/steps/legacy';
export type { SemanticActors, SemanticTypes, SemanticTypeNames, SemanticTypesLoaded, SemanticMessageFactories, Named, Attachment } from './runtime/steps/named-slots';
export {
  type UseCase,
  type InputOf,
  UseCases,
  type UseCaseDefinition,
  type HttpEntry,
  type MessageUseCase,
  type MessageEntry,
} from './runtime/use-cases/use-case';
export type { HttpAccess } from './vocabulary/outcome-kind';
export { ActorProperty, type ActorPropertyDefinition } from './runtime/actors/actor-property';
/** An event, declared once by its producer: `Messages.create({ topic, name, factory, key })`. */
export {
  Messages,
  type Message,
  type MessageDefinition,
} from './runtime/use-cases/event';
/**
 * DOM observation: a page is a route-scoped lens on the browser; an element projects `Dom → object(s)`
 * asserted by row-match, like a published message. `UI.components.` says what an element is, `UI.by.` how to find it, and
 * the page owns them. `Browser` reads what no element holds: the route, the local and session storages, and the cookies.
 */
export {
  UI,
  Browser,
  Kind,
  PageRole,
  type Page,
  type AnyPage, type PageScope, type ScopeRoot, type PlainLocator, type AriaRole, type WholeScreen,
  type Selector,
  type Locator,
  type Actionable,
  type ActionTarget,
  type BrowserReading,
  type ChoiceHandle,
  type DialogHandle,
  type DisclosureHandle,
  type ElementTarget,
  type CaughtObservable,
  type ShownObservable,
  type ToasterObservable,
} from './runtime/front/pages';
/**
 * `Then.UI.RouteIs` over `Browser.route`. User actions go through `When.ActorPerforms`, the actor carrying
 * `navigate`/`click`/`fill`.
 */
export { type ThenUi } from './runtime/front/ui';
/**
 * Sending an event, at runtime: the incoming event is given first to a `When.MessageReceived` callback, the
 * infra plugs in `publish` and the message factories of the channel.
 */
export {
  type MessageDelivery,
  type MessageAddress,
  type MessageHeaders,
} from './runtime/systems/event-transport';
/**
 * A DataTable passed to `should.contain` or `should.containExactly` is read towards the observed type; `<null>`/`<any>`
 * express NULL and a field that does not matter.
 */
export {
  type ExpectedRow,
  type ExpectedTable,
} from './runtime/fact-checks/row-match';
/** What a `Then` observed, as its callback reads it: the type a helper declares to take it and keep `should` on what it gives back. */
export { type Observed } from './runtime/observed-values/observed-types';
export {
  type ActorConstructor,
  type ActorType,
} from './runtime/actors/actor-registry';

offerHeldSystemsReader(() => heldSystemsOfSuite());

/**
 * Filled by `Then.Fact` proofs at registration, read by the `Before` hook to deduce from a pickle what the scenario
 * will observe.
 */
const effects = new EffectRegistry();

/**
 * Adopted when the run starts. Read before each scenario to call their `reset`, and to tell what is declared
 * but observed by nobody: a stateful system's blind spot, which no journal reports in its place.
 */
const systems = new SystemRegistry();

/**
 * Every module of the suite is loaded when the run starts, whatever imports it: the views built by then are
 * the suite's, and the registry closes. A view that listens before the first scenario without its driver
 * stops the run here, once, rather than failing every scenario.
 */
function adoptDeclaredViews(): void {
  systems.adopt(declaredViews());
  closeDeclaredViews();
  const unwired = unwiredViews(declaredViews().map((declared) => declared.view));
  if (unwired.length > 0) throw new Error(`The run cannot start:\n${unwired.map((line) => `- ${line}`).join('\n')}`);
}

export interface SemanticOptions {
  /**
   * The project's actor types, by the name the phrases use. Each key is a placeholder type
   * (`{customer}`), and `{actor}` stands for any of them. `default` is refused: no actor is
   * ever implied.
   */
  readonly actors?: Record<string, ActorConstructor<Actor>>;
  /**
   * Replaces `drivers` and `transports`. Built by `back()` (system) or `front(...)` (playwright), it
   * registers the drivers and carries the transports, so the corpus handles neither and declares one family per line.
   *
   * ```ts
   * const infra = back({ baseUrl }).withDatabase({ url: databaseUrl }).withExternalApis({ mockUrl });
   * initSemantics({ actors, infra });
   * ```
   *
   * Or a function that builds it once its addresses exist, awaited before the library's first hook: the suite whose
   * containers start in the test process (Testcontainers) and that cannot await at the top of a CommonJS module.
   */
  readonly infra?: DeclaredInfra | (() => Promise<DeclaredInfra>);
  /**
   * Apart from systems: a page is a route-scoped lens on the browser. The library sets their journal
   * elements' observers (toasters) before the first scenario.
   */
  readonly pages?: readonly AnyPage[];
}

/**
 * ```ts
 * initSemantics({
 *   actors: { customer: Customer, merchandiser: Merchandiser },
 * });
 * ```
 *
 * One call on purpose: the three gestures it replaces imposed an order nothing checked, and a `defineActors` called
 * after the observation was installed silently left `{actor}` phrases unmatched. Without this call the library stays
 * strictly inert; with it, a scenario whose phrases name no system takes no snapshot.
 */
export function initSemantics(options: SemanticOptions): void {
  // A system of another version than the one this release was built against breaks anywhere, far from the cause.
  const systemProblem = systemVersionProblem(REQUIRED_SYSTEM, SYSTEM_VERSION);
  if (systemProblem !== undefined) throw new Error(systemProblem);
  sayUnreadConfiguration();
  applyMountPoints();
  useDeclaredSecretNames(process.cwd());
  const { infra } = options;
  const builtLater = typeof infra === 'function' ? infra : undefined;
  const sutCalls = new SutCallRecorder();
  if (builtLater !== undefined) buildInfraBeforeAll(builtLater, sutCalls, options.actors);
  // First: the corpus's systems ask for their driver at the first scenario, so it is injected now, unconnected.
  else wireInfra(typeof infra === 'function' ? undefined : infra, sutCalls, options.actors);
  defineActors(options.actors);
  usePages(options.pages ?? []);
  // The first step hook declared: the connection's calls must fall neither into the routes a When calls nor
  // into the scenario's measure. A connection lasts a scenario.
  beforeEachScenarioFirstStep(cucumberBeforeStep as never, BOOTSTRAP_TIMEOUT_MS, (step) => openScenarioChannels(systems, connectsAsClient, step));
  // Declared before the observation's: Cucumber runs `After` hooks last declared first, and the observation reads the
  // connection's messages there.
  (cucumberAfter as unknown as (options: { timeout: number }, handler: () => Promise<void>) => void)({ timeout: BOOTSTRAP_TIMEOUT_MS }, () =>
    systems.endScenarioAll(connectsAsClient),
  );
  // The scenario's now, fixed at its first step: a step hook, which Cucumber does not count as a step.
  (cucumberBeforeStep as unknown as (handler: (this: unknown, parameter: { pickleStep?: { type?: string } }) => void) => void)(function (this: unknown, parameter) {
    scenarioClock.stamp(this);
    scenarioTimeline.stepStarts(this, parameter.pickleStep?.type === 'Action');
  });
  // Step hooks cannot be declared once the run has started: an infra built later gets its capture now, aimed later.
  if (builtLater !== undefined || sutCalls.aimed) captureSutCalls(sutCalls);
  captureSentMessages();

  observeEffects();
  recordReplays();
}

// Under the project's own command, nothing else says it; each worker of a parallel run loads the suite once more.
function sayUnreadConfiguration(): void {
  if (process.env['CUCUMBER_WORKER_ID'] !== undefined) return;
  sayUnknownConfigurationKeysOnce(process.cwd(), () => projectTranslator(process.cwd(), process.env), (text) => process.stderr.write(`${text}\n`));
}

// Read from semantic-cucumber.json, which `run` read too: the same mount points place the mocks and set the application's variables.
function applyMountPoints(): void {
  const mountPoints = mountPointsOf(loadRunConfig(process.cwd()));
  const loadingError = mountPointsLoadingError(mountPoints);
  if (loadingError !== undefined) throw new Error(loadingError);
  useMountPoints(mountPoints);
}

function wireInfra(declared: DeclaredInfra | undefined, sutCalls: SutCallRecorder, actors: SemanticOptions['actors'] = {}): void {
  if (declared instanceof FrontInfra) refuseBackActorsOnAFront(actors);
  // What back() and front() build carries its wiring at run time, out of their published types.
  const infra = declared as Infra | undefined;
  infra?.activate();
  const { http, events } = resolveTransports(infra);
  if (http !== undefined) useHttp(http);
  if (http?.baseUrl !== undefined) sutCalls.aimAt(http.baseUrl);
  executionLog.recordSutCallsUnrecorded(http?.baseUrl === undefined);
  if (events !== undefined) useMessageTransport(events);
}

// Declared before the library's other hooks, so its drivers exist when they start them.
function buildInfraBeforeAll(build: () => Promise<DeclaredInfra>, sutCalls: SutCallRecorder, actors: SemanticOptions['actors']): void {
  (cucumberBeforeAll as unknown as (options: { timeout: number }, handler: () => Promise<void>) => void)({ timeout: INFRA_BUILD_TIMEOUT_MS }, async () => {
    let infra: DeclaredInfra;
    try {
      infra = await build();
    } catch (error) {
      throw new Error(`The infra given to initSemantics could not be built: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
    }
    wireInfra(infra, sutCalls, actors);
  });
}

// The routes a scenario's When steps call, migrated or not: what tells a route tested by an old step from one never called.
function captureSutCalls(recorder: SutCallRecorder): void {
  listenToOutgoingRequests((method, origin, path) => recorder.accept(method, origin, path));
  installSutCallCapture({
    recorder,
    beforeStep: cucumberBeforeStep as never,
    afterStep: cucumberAfterStep as never,
    record: (scenario, calls) => executionLog.recordSutCalls(scenario, calls),
  });
}

// What the steps send to the service on its push channels and buses: what it receives, measured as what it emits.
function captureSentMessages(): void {
  const recorder = new SentMessageRecorder();
  listenToSentMessages((sent) => recorder.accept(sent));
  installSentMessageCapture({
    recorder,
    beforeStep: cucumberBeforeStep as never,
    afterStep: cucumberAfterStep as never,
    record: (scenario, sent) => executionLog.recordSentMessages(scenario, sent),
  });
}

// The front replay: inert unless the browser client was asked to capture.
function recordReplays(): void {
  const stepReads = new StepReads();
  currentObservation.onRead((system, result) => stepReads.record(system, result));
  installReplay({
    before: cucumberBefore as never,
    beforeStep: cucumberBeforeStep as never,
    afterStep: cucumberAfterStep as never,
    after: cucumberAfter as never,
    afterAll: (options, handler) => cucumberAfterAll(options, handler),
    beforeMessagePublished,
    capture: replayCapture,
    recordReplay: (scenario, keyframes) => executionLog.recordReplay(scenario, keyframes),
    recordAssets: (assets) => executionLog.recordReplayAssets(assets),
    beginStepReads: () => stepReads.begin(),
    outcomeOfStep: () => outcomePlan(stepReads.take(), (observed) => assertionEvidence.matchedIn(observed)),
  });
}

const definitions = {
  Given: attributedToCaller(cucumberGiven) as never,
  When: attributedToCaller(cucumberWhen) as never,
  Then: attributedToCaller(cucumberThen) as never,
};

// Cucumber's types are reused as is, so users get the overloads they know; the only forced typing is confined here.
// `withKeywordOperations` attaches the semantic operations (`Given.Actor`, `When.ActorPerforms`…), which register
// exactly like the bare function.
const effectDependencies = { effects, observation: () => currentObservation };

// The moment every `{instant}` of a scenario starts from.
const scenarioClock = new ScenarioClock();
scenarioTimeline.follow(scenarioClock);
// A seed's `3 days ago` and a Then's are one instant only if both read the scenario's clock.
useCellInstants((cell) => instantNamedBy(cell, scenarioTimeline.reference().scenarioNow));

// 049: the library compiles each semantic phrase into the regex Cucumber matches, right before
// Cucumber builds its definitions — every type is declared by then, the suite's and the actors.
const phraseCompilation = new PhraseCompilation();
compilingBeforeFinalize(supportCodeLibraryBuilder, phraseCompilation, () =>
  chainedSlotTypes(
    librarySlotTypes({ types: actorTypes, enter: enteringActors(actorTypes, currentActors) }),
    cucumberSlotTypes(cucumberRegistry(supportCodeLibraryBuilder)),
    builtInSlotTypes(scenarioClock),
  ),
);
const phrases = {
  track: (step: PhraseStep) => phraseCompilation.track(step, lastRegistered(supportCodeLibraryBuilder, step.phrase.source)),
};
// 053: a step's former body plays in a scenario that still has a non-semantic step.
const legacy = legacyDependencies(cucumberBefore as never, (text) => phraseCompilation.recognizes(text));
// A scenario of an event names the use case it tests before its event is sent.
const useCaseTag = useCaseTagDependencies(cucumberBefore as never);
const operationDeps = { effects: effectDependencies, phrases, legacy, useCaseTag };

/** Declares a step that sets the scene, with `Given.Actor`, `Given.Fact` and the other operations. */
export const Given = withKeywordOperations('Given', definitions.Given, operationDeps) as unknown as WithKeywordOperations<
  typeof cucumberGiven,
  'Given'
>;
const declaredWays = wayDependencies(cucumberBefore as never, cucumberAfter as never);
/** Declares the step that acts, with `When.ActorPerforms`, `When.MessageReceived` or `When.ActorInteractsWithUI`. */
export const When = withKeywordOperations('When', definitions.When, {
  ...operationDeps,
  ways: declaredWays,
}) as unknown as WithKeywordOperations<typeof cucumberWhen, 'When'>;
/** Declares a step that checks, with `Then.Fact`, `Then.Result` or `Then.HttpStatus`. */
export const Then = withKeywordOperations('Then', definitions.Then, operationDeps) as unknown as WithKeywordOperations<
  typeof cucumberThen,
  'Then'
> & {
  /** What a `Then` checks on the screen alone: the route reached, and the two refusals a screen tells. */
  readonly UI: ThenUi;
};

// Attached once `Then.Fact` exists: a pass-through to `Then.Fact(…).holdsIn(Browser.route)`.
attachUiThens(Then as never, cucumberBefore as never, lazyRuntimeMatcher(), cucumberAfter as never);

/** What the hooks of a run share: when it started and what watching cost. */
interface RunTracking {
  startedAt: number;
  readonly watchCost: WatchCost;
  readonly undeclaredTablesCost: WatchCost;
}

/** The scenarios whose result says a step was never played: Cucumber runs no step hook for them. */
interface UnplayedSteps {
  readonly undefinedSteps: ReadonlySet<string>;
  readonly ambiguousSteps: ReadonlySet<string>;
}

// The declaration order of the hooks is the order Cucumber plays them in (an `After` in reverse): it is kept as is.
function observeEffects(): void {
  connectSessionAndWindow();
  const runtimeMatcher = lazyRuntimeMatcher();
  currentObservation.explainUnwatched((system) =>
    effects
      .entries()
      .filter((entry) => entry.system === system)
      .flatMap((entry) => runtimeMatcher().unknownTypes(entry.pattern)),
  );
  const tracking: RunTracking = { startedAt: performance.now(), watchCost: new WatchCost(), undeclaredTablesCost: new WatchCost() };
  currentObservation.meterWatchWith(tracking.watchCost);
  const busTaps = new BusTaps(busDrivers);
  const runConfig = loadRunConfig(process.cwd());
  const apiCalls = new ApiCalls();
  const stepObservation = readRunVariables(process.env).observe ? stepObservationOf(busTaps, runConfig, apiCalls) : undefined;

  installObservation({
    effects,
    observation: currentObservation,
    ...cucumberStepHooks(),
    ...scenarioLifecycle(),
    ...observationRecords(),
    ...watchedSystems(runConfig, tracking, apiCalls),
    nextReadTurn,
    settleBuses: async (scenario) => {
      const { late, unverified } = await settleBuses(BUS_SETTLE_BOUND_MS);
      unobservedLog.record(scenario, [
        ...late.map((system) => ({ reason: 'busLate' as const, system, waitedMs: BUS_SETTLE_BOUND_MS })),
        ...unverified.map((system) => ({ reason: 'busUnverified' as const, system })),
      ]);
    },
    settlePage: settleThePlayedPage,
    matches: (text, pattern) => runtimeMatcher().matches(text, pattern),
    isSemanticStep: (text) => phraseCompilation.recognizes(text),
    ...(stepObservation === undefined
      ? {}
      : { observeSteps: stepObservation, reportStepObservation: (observed, scenario) => executionLog.recordStepObservation(scenario, observed) }),
  });
  registerBootstrap(tracking);
  const unplayed = collectUnplayedSteps();
  registerEndOfRunNotices(tracking, stepObservation, unplayed, runtimeMatcher);
  registerShutdown(busTaps);
}

function connectSessionAndWindow(): void {
  // An actor's gesture login: its session is captured. Without a browser, the login plays as is, a back
  // authenticating per request.
  useSessionCapture(browserSessions.capture);
  // Lets business views be scoped to the act without receiving the delta, and without the system package depending on
  // this one at runtime.
  useWindow((system) => currentObservation.delta(system));
}

// Built once the support files are loaded: the suite's types and its actors are registered by then.
function lazyRuntimeMatcher(): () => StepMatcher {
  let matcher: StepMatcher | undefined;
  return () => (matcher ??= new StepMatcher(registeredParameterTypes(supportCodeLibraryBuilder), actorTypes.names(), 'lenient'));
}

function stepObservationOf(busTaps: BusTaps, runConfig: ReturnType<typeof loadRunConfig>, apiCalls: ApiCalls): StepObservation {
  return new StepObservation([
    new TableTouches(() => sqlDatabases(sqlDrivers()), systems, runConfig.watchUndeclared?.ignore ?? [], ROW_LIMITS),
    new MockTouches({ mappings: async () => (await optionalHttpDriver()?.mappings?.()) ?? [] }, () => systems.apiOperations(), ROW_LIMITS.maxText),
    new CallTouches(apiCalls, () => systems.apiOperations(), ROW_LIMITS.maxText),
    new MessageTouches(() => busTaps.buses(), () => systems.topicJournals().map((journal) => journal.name), ROW_LIMITS.maxText),
  ]);
}

// The mark of the act and the last reading wait for the page, up to 3 s, the last one for the buses too, up to 3.5 s:
// beyond Cucumber's 5 s for a hook. A project's longer default stays, when it set it before.
const STEP_HOOK_TIMEOUT_MS = Math.max(30_000, (supportCodeLibraryBuilder as unknown as { defaultTimeout?: number }).defaultTimeout ?? 0);

function cucumberStepHooks(): Pick<ObservationDependencies, 'before' | 'beforeStep' | 'afterStep' | 'after'> {
  const timed = (register: typeof cucumberAfterStep) => (hook: never) => register({ timeout: STEP_HOOK_TIMEOUT_MS }, hook);
  return { before: cucumberBefore as never, beforeStep: timed(cucumberBeforeStep) as never, afterStep: timed(cucumberAfterStep) as never, after: cucumberAfter as never };
}

function scenarioLifecycle(): Pick<ObservationDependencies, 'beginScenario' | 'endScenario' | 'prepare'> {
  return {
    // The report finds the scenario's sequence by this id.
    beginScenario: (scenario) => executionLog.beginAttempt(scenario, beginScenarioTrace()),
    endScenario: () => endScenarioTrace(),
    // The library forgets its own memory unasked; the project's is cleared only by the `reset` it wrote and declared.
    prepare: async () => {
      await forgetCaches();
      forgetStubbedQueries();
      await systems.resetAll();
      // The browser is shared between scenarios: without this its storage and cookies would leak.
      await resetDrivers();
      forgetTheScreen();
    },
  };
}

type RecordKey = Exclude<Extract<keyof ObservationDependencies, `report${string}`>, 'reportStepObservation'>;

/** What the observation finds about a scenario goes to the log, the one memory the report and the console read. */
function observationRecords(): Pick<ObservationDependencies, RecordKey> {
  return {
    report: (movements, scenario, inherited) => executionLog.record(scenario, movements, inherited),
    reportObserved: (movements, scenario) => executionLog.recordObserved(scenario, movements),
    reportScreenReads: (reads, scenario) => executionLog.recordScreenReads(scenario, reads),
    reportOtherReactions: (movements, scenario) => executionLog.recordOtherReactions(scenario, movements),
    reportUnchanged: (unchanged, scenario) => executionLog.recordUnchanged(scenario, unchanged),
    reportActBefore: (stubs, scenario) => executionLog.recordActBefore(scenario, stubs),
    reportOutages: (outages, scenario) => executionLog.recordOutages(scenario, outages),
    reportUncalled: (stubs, scenario) => executionLog.recordUncalled(scenario, stubs),
    reportSeeded: (movements, scenario) => executionLog.recordSeeded(scenario, movements),
    reportConsumed: (movements, scenario) => executionLog.recordConsumed(scenario, movements),
    reportReceived: (events, scenario) => executionLog.recordReceivedEvents(scenario, events),
    reportEffectsNotJudged: (reason, scenario) => effectsJudgementLog.record(scenario, reason),
    reportUnmockedQueries: (calls, scenario) => unmockedQueriesLog.record(scenario, calls),
    reportUndeclaredTables: (tables, scenario) => executionLog.recordUndeclaredTables(scenario, tables),
    reportUndeclaredCalls: (calls, scenario, unverified) => executionLog.recordUndeclaredCalls(scenario, calls, unverified),
    reportOutboundCalls: (calls, scenario) => executionLog.recordOutboundCalls(scenario, calls),
    reportStaticCalls: (calls, scenario) => executionLog.recordStaticCalls(scenario, calls),
  };
}

type WatchedSystems = 'declaredJournals' | 'declares' | 'watchedStates' | 'watchedPresentStates' | 'undeclaredTables' | 'undeclaredCalls' | 'staticMappings';

function watchedSystems(runConfig: ReturnType<typeof loadRunConfig>, tracking: RunTracking, apiCalls: ApiCalls): Pick<ObservationDependencies, WatchedSystems> {
  return {
    // Watched even without a phrase: the only way to say a topic moves while nobody looks.
    declaredJournals: () => systems.journals(),
    // A page is declared by `pages`; an external API's mock server is reset by the infra.
    declares: (journal) => isPageJournal(journal) || isApiOperation(journal) || systems.holds(journal),
    watchedStates: () => systems.watchedStates(),
    watchedPresentStates: () => systems.watchedPresentStates(),
    undeclaredTables: new UndeclaredTables(runConfig.watchUndeclared ?? {}, sqlDrivers, systems, tracking.undeclaredTablesCost),
    undeclaredCalls: pageLoading.watched(new UndeclaredCalls(apiCalls, () => systems.declaredRoutes())),
    staticMappings: new StaticMappings(mockMappingIds, () => systems.declaredRoutes()),
  };
}

// The library owns observation as it owns emission: it subscribes the declared buses itself, so the corpus no
// longer writes `BeforeAll(orderEvents.watch())`. It bootstraps the drivers at the same time: WireMock's static
// setup (`Drivers.wiremock(url, { baseline })`) loads here, with no helper of its own driving the WireMock admin, nor loading hook, in the suite.
function registerBootstrap(tracking: RunTracking): void {
  (cucumberBeforeAll as unknown as (options: { timeout: number }, handler: () => Promise<void>) => void)({ timeout: BOOTSTRAP_TIMEOUT_MS }, async () => {
    tracking.startedAt = performance.now();
    adoptDeclaredViews();
    const refusal = declaredRoutesRefusal(declaredMountPoints(), systems.declaredRoutes(), systems.declaredBackends());
    if (refusal !== undefined) throw new Error(refusal);
    if (!endOfRunNoticesTakenOver()) warnOfParameterTypeCoincidences();
    await openTheDrivers();
    await systems.watchAll((family) => !connectsAsClient(family));
    // One subscription per bus, once every view has declared its topics.
    await openBuses();
  });
}

// Cucumber runs no step hook for an undefined or ambiguous step: the scenario's result is where it shows.
function collectUnplayedSteps(): UnplayedSteps {
  const undefinedSteps = new Set<string>();
  const ambiguousSteps = new Set<string>();
  const unplayedSteps = new Map([
    ['UNDEFINED', undefinedSteps],
    ['AMBIGUOUS', ambiguousSteps],
  ]);
  (cucumberAfter as unknown as (handler: (parameter: UnplayedScenarioParameter) => void) => void)((parameter) => {
    const scenario = identityOf(parameter);
    executionLog.recordOutcome(scenario, (parameter.result?.status ?? 'UNKNOWN').toLowerCase());
    unobservedLog.record(scenario, viewsBuiltLate().map((view) => ({ reason: 'viewBuiltLate' as const, system: String((view as { name?: unknown }).name) })));
    const collected = unplayedSteps.get(parameter.result?.status ?? '');
    if (collected === undefined) return;
    for (const step of parameter.pickle?.steps ?? []) if (step.text !== undefined) collected.add(step.text);
  });
  return { undefinedSteps, ambiguousSteps };
}

function registerEndOfRunNotices(tracking: RunTracking, stepObservation: StepObservation | undefined, unplayed: UnplayedSteps, runtimeMatcher: () => StepMatcher): void {
  (cucumberAfterAll as unknown as (handler: () => void) => void)(() => {
    for (const notice of endOfRunNotices(tracking, stepObservation, unplayed, runtimeMatcher)) {
      if (notice !== '') process.stdout.write(`${notice}\n`);
    }
  });
}

function endOfRunNotices(tracking: RunTracking, stepObservation: StepObservation | undefined, unplayed: UnplayedSteps, runtimeMatcher: () => StepMatcher): string[] {
  const translate = projectTranslator(process.cwd(), process.env);
  const spentMs = performance.now() - tracking.startedAt;
  // Said by the run's summary when there is one; the others explain a step that failed just above.
  const summarised = endOfRunNoticesTakenOver();
  return [
    ...(summarised
      ? []
      : [observedRunsNotice(loggedRunsOf(executionLog), unmeasuredSystemsOf(systems.knownAs(), effects.measured()), translate)]),
    outsideRunNotice(
      outsideRunGapsOf({
        formatterAttached: executionReportAttached(),
        inAWorker: process.env['CUCUMBER_WORKER_ID'] !== undefined,
        waysDeclared: declaredWays.declared(),
        config: loadRunConfig(process.cwd()),
      }),
      translate,
    ),
    formatWatchCost(tracking.watchCost.summary(), spentMs, translate),
    formatWatchCost(tracking.undeclaredTablesCost.summary(), spentMs, translate, UNDECLARED_TABLES_NOTICE),
    stepObservation === undefined ? '' : observationNotice(stepObservation.spentMs(), stepObservation.unwatched(), translate),
    ...unobservedNoticesOf(unobservedOfRun(unobservedLog.snapshot())).map(({ text }) => `\n${translate(text.key, text.params)}`),
    describeArticleHints([...unplayed.undefinedSteps], semanticPhrases(supportCodeLibraryBuilder), runtimeMatcher(), translate).join('\n'),
    describeSharedPhraseCollisions(
      sharedPhraseCollisions(
        [...unplayed.ambiguousSteps],
        registeredDefinitions(supportCodeLibraryBuilder, (text, pattern) => runtimeMatcher().matches(text, pattern)),
      ),
      translate,
    ).join('\n'),
  ];
}

function registerShutdown(busTaps: BusTaps): void {
  (cucumberAfterAll as unknown as (handler: () => Promise<void>) => void)(async () => {
    await busTaps.close();
    await closeDrivers();
  });
}

type UnplayedScenarioParameter = Parameters<typeof identityOf>[0] & {
  readonly pickle?: { readonly steps?: readonly { readonly text?: string }[] };
  readonly result?: { readonly status?: string };
};

/** Every support file is loaded by now: the suite's types and its regex steps are all registered. */
function warnOfParameterTypeCoincidences(): void {
  const suiteNames = new Set(
    suiteParameterTypes(supportCodeLibraryBuilder, () => false).map(({ name }) => name),
  );
  const coincidences = parameterTypeCoincidences(
    regexStepDefinitions(supportCodeLibraryBuilder),
    registryOwner(cucumberRegistry(supportCodeLibraryBuilder), (name) => suiteNames.has(name)),
  );
  const lines = describeParameterTypeCoincidences(coincidences, projectTranslator(process.cwd(), process.env));
  if (lines.length > 0) process.stderr.write(`${lines.join('\n')}\n`);
}

/**
 * A push client connects to the application as a user, and the server resolves that user through what
 * the suite sets up in its own BeforeAll (its WireMock stubs): it waits for the first step.
 * A bus stays in the BeforeAll: subscribing calls no application, and a later subscription would deliver
 * the topic's earlier messages after the first scenario's mark.
 */
function connectsAsClient(family: string): boolean {
  return family === 'push';
}

// Outlasts the slowest driver bootstrap — a Kafka consumer waits up to 60 s for its partitions —
// rather than the 5 s Cucumber gives a hook by default.
const BOOTSTRAP_TIMEOUT_MS = 120_000;
// A first run pulls the images its containers start from: minutes, not seconds.
const INFRA_BUILD_TIMEOUT_MS = 600_000;

const actorTypes = new ActorTypeRegistry();

/** Fed by the parameter types. */
const currentActors = new CurrentActors();

/**
 * A map rather than N calls, so the analysis has one site to read. Each name becomes a placeholder type
 * (`{customer}`), read when phrases compile: declaration order no longer matters.
 */
function defineActors(types: Record<string, ActorConstructor<Actor>> = {}): void {
  for (const [name, Class] of Object.entries(types)) {
    refuseReservedActorName(name);
    actorTypes.define(name, Class);
  }
}

function refuseReservedActorName(name: string): void {
  if (name === 'default') {
    throw new Error(
      'initSemantics({ actors: { default } }): there is no default actor anymore. The actor is written in ' +
        "the phrase: '{customer} opens …', with customer declared here. Remove the `default` entry.",
    );
  }
  if (RESERVED_TYPE_NAMES.has(name)) {
    throw new Error(
      `initSemantics({ actors: { '${name}': … } }): "${name}" is a type of the library or of Cucumber, and ` +
        `{${name}} would no longer mean it. Give the actor type another name.`,
    );
  }
}

function createActor<T extends Actor>(name: string, type: ActorType<T>): T {
  return currentActors.require().create(name, type);
}
