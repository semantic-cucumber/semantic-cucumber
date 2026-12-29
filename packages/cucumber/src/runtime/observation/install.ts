import { assertAwaitedWritesStubbed } from '@semantic-cucumber/system/internal';
import { earlyEmptinessLog } from './closing/early-emptiness-log';
import { identityOf, type PickledScenario, type ScenarioIdentity } from '../../vocabulary/scenario-identity';
import { statesHolding } from './holding-states';
import { isInheritedScenario } from '../steps/legacy';
import type { EffectRegistry } from '../fact-checks/effects';
import type { ReceivedMessage } from '../systems/event-transport';
import type { StepPattern } from '../../vocabulary/steps/step-pattern';
import { currentScreenReads, type ScreenRead } from '../fact-checks/screen-reads';
import type { AnyObservable, ConsumedMovement, Movement, ScenarioObservation } from './observation';
import type { StaticMappings } from './static-mappings';
import type { RecordedRequest } from '@semantic-cucumber/system';
import type { UndeclaredWatch } from './undeclared/undeclared-watch';
import { UNCALLED_GRACE_MS } from './undeclared/uncalled-stubs';
import type { StepObserving } from './observed-steps';
import { enterStepPhase } from '../../model/current-step-phase';
import { stepPlaceOf, type GherkinDocumentLike } from './step-place';
import { ScenarioObservationState } from './scenario-observation-state';
import { CLOSING_FINDINGS } from './scenario-closing';
import { frontActs, type FrontActs } from '../front/front-acts';
import type { EffectsNotJudged } from '../../model/facts/run/execution';
import type { OutageMet, OperationCalls, UndeclaredCall, UndeclaredTable, StaticCall, UnmockedQuery, ObservedScenario, UnverifiedCalls } from '../../model/facts/run/observed-run';

/** What Cucumber gives of a scenario before its first step. */
export interface ScenarioHookParameter extends PickledScenario {
  readonly pickle?: PickledScenario['pickle'] & {
    readonly steps?: readonly { readonly text?: string; readonly type?: string }[];
  };
}

export interface StepHookParameter {
  readonly gherkinDocument?: GherkinDocumentLike;
  readonly pickleStep?: { readonly type?: string; readonly text?: string; readonly astNodeIds?: readonly string[] };
  readonly result?: { readonly status?: string };
}

type ObservedFrontActs = Pick<FrontActs, 'watch' | 'enterStep' | 'sort' | 'playedInBrowser' | 'attributesEffects' | 'leavesAnOpenedPageLoading'>;

export interface ObservationDependencies {
  readonly effects: EffectRegistry;
  readonly observation: ScenarioObservation;
  readonly before: (handler: (parameter: ScenarioHookParameter) => void | Promise<void>) => void;
  readonly beforeStep: (handler: (parameter: StepHookParameter) => Promise<void>) => void;
  readonly afterStep: (handler: (parameter: StepHookParameter) => Promise<void>) => void;
  readonly after: (handler: (parameter: ScenarioHookParameter) => Promise<void>) => void;
  /** Opens a new read turn: a read shared before this step is not handed out again. */
  readonly nextReadTurn?: () => void;
  /** Matches as Cucumber does, with the types Cucumber registered — a divergence leaves a system unwatched. */
  readonly matches: (text: string, pattern: StepPattern) => boolean;
  /** `checksUnseen`: from the When on, a step plays a former body, whose checks the observation cannot see. */
  readonly report: (movements: readonly Movement[], scenario: ScenarioIdentity, checksUnseen: boolean) => void;
  /** What no phrase checked in a scenario an event triggered: the library cannot tell which handler did it. */
  readonly reportOtherReactions?: (movements: readonly Movement[], scenario: ScenarioIdentity) => void;
  /**
   * Waits for the buses to deliver what is on its way, before the last reading of the scenario
   *: a message published before the act answered, or the write a service makes once it
   * consumed the suite's event, would otherwise fall outside every window.
   */
  readonly settleBuses?: (scenario: ScenarioIdentity) => Promise<void>;
  /** Waits for the page at rest before the mark of the act and before the last reading: an app goes on after the Then it satisfied. */
  readonly settlePage?: () => Promise<void>;
  /** How the grace delay before re-reading uncalled stubs is waited; a real timer by default. */
  readonly wait?: (ms: number) => Promise<void>;
  /** Whether a Gherkin step is played by a semantic phrase; without it, every scenario counts as semantic. */
  readonly isSemanticStep?: (text: string) => boolean;
  /** For the report's black box. */
  readonly reportObserved?: (movements: readonly Movement[], scenario: ScenarioIdentity) => void;
  /** What the state checks of the screen read when they passed: neither a change nor its absence. */
  readonly reportScreenReads?: (reads: readonly ScreenRead[], scenario: ScenarioIdentity) => void;
  /** The systems a phrase measured unchanged: what tells "nothing happened" from "nobody looked". */
  readonly reportUnchanged?: (systems: readonly string[], scenario: ScenarioIdentity) => void;
  readonly reportUncalled?: (stubs: readonly string[], scenario: ScenarioIdentity) => void;
  readonly reportOutages?: (outages: readonly OutageMet[], scenario: ScenarioIdentity) => void;
  /** The stubs called before the event arrived and not by its reaction, empty when none. */
  readonly reportActBefore?: (stubs: readonly string[], scenario: ScenarioIdentity) => void;
  /** The black box's input payload. */
  readonly reportSeeded?: (movements: readonly Movement[], scenario: ScenarioIdentity) => void;
  /** What the mocked queries returned during the `When`: the other input. */
  readonly reportConsumed?: (movements: readonly ConsumedMovement[], scenario: ScenarioIdentity) => void;
  readonly reportReceived?: (events: readonly ReceivedMessage[], scenario: ScenarioIdentity) => void;
  readonly reportEffectsNotJudged?: (reason: EffectsNotJudged | undefined, scenario: ScenarioIdentity) => void;
  /**
   * Opens the scenario's trace: the requests to the SUT carry its id, so the sequence is found afterwards.
   * Called on entry, before any step.
   */
  readonly beginScenario?: (scenario: ScenarioIdentity) => void;
  /** Outside a scenario, no request is correlated. */
  readonly endScenario?: () => void;
  /**
   * Resets the library's memory, then the project's systems. Before the scenario rather than in an `After`:
   * `closeGroup` re-reads the observables, and a reset on that side would falsify its findings.
   */
  readonly prepare?: () => Promise<void>;
  /**
   * Named by a phrase or not: without them, the findings can only expose what a phrase already names, never a
   * complete blind spot.
   */
  readonly declaredJournals?: () => readonly AnyObservable[];
  /**
   * Whether the project declared the system a journal belongs to. A journal some phrase of the corpus names is
   * watched in every scenario only then: a system left out of `systems` is looked at by its own phrases alone,
   * and asks for its driver nowhere else.
   */
  readonly declares?: (journal: AnyObservable) => boolean;
  /**
   * Watched by a cheap fingerprint rather than reading rows, which makes watching a table in every scenario
   * affordable. A write no phrase measures becomes a silent effect, like an unasserted email.
   */
  readonly watchedStates?: () => readonly AnyObservable[];
  /** The browser's storages: watched by their fingerprint only, having no rows the seed window could diff. */
  readonly watchedPresentStates?: () => readonly AnyObservable[];
  /** The gestures of a front scenario's `When`, which say whether an effect nobody checked is a hole; the library's by default. */
  readonly frontActs?: ObservedFrontActs;
  /** The tables no view declares, fingerprinted around the `When`: shown, never blamed. */
  readonly undeclaredTables?: UndeclaredWatch<UndeclaredTable>;
  readonly reportUndeclaredTables?: (tables: readonly UndeclaredTable[], scenario: ScenarioIdentity) => void;
  /** The external API calls on no declared route, read in the mock server's journal around the `When`. */
  readonly undeclaredCalls?: UndeclaredWatch<UndeclaredCall> & {
    declaredCalls?(): readonly OperationCalls[] | undefined;
    actCalls?(): readonly RecordedRequest[] | undefined;
    unmockedQueries?(): readonly UnmockedQuery[];
    unverified?(): UnverifiedCalls;
  };
  readonly reportUndeclaredCalls?: (calls: readonly UndeclaredCall[], scenario: ScenarioIdentity, unverified?: UnverifiedCalls) => void;
  readonly reportOutboundCalls?: (calls: readonly OperationCalls[], scenario: ScenarioIdentity) => void;
  readonly staticMappings?: Pick<StaticMappings, 'mark' | 'served'>;
  readonly reportStaticCalls?: (calls: readonly StaticCall[], scenario: ScenarioIdentity) => void;
  readonly reportUnmockedQueries?: (calls: readonly UnmockedQuery[], scenario: ScenarioIdentity) => void;
  /** `run --observe`: what each step touches, declared or not, to migrate a scenario from its Box. */
  readonly observeSteps?: StepObserving;
  readonly reportStepObservation?: (observed: ObservedScenario, scenario: ScenarioIdentity) => void;
}

/**
 * The pickle gives the whole scenario before its first step, effect phrases included: the systems to snapshot are
 * those it names, plus the corpus journals, which cost a counter and are the only way to see an effect nobody
 * observes. A corpus without effect phrases pays nothing.
 *
 * The measuring window is the `When` group: a mark on entry, a delta asked by the following `Then`. `Given` steps stay
 * outside any measure, which is non-negotiable: an email sent by a setup step is the effect of no act.
 *
 * Explicit opt-in: installing hooks is not neutral.
 */
export function installObservation(deps: ObservationDependencies): void {
  const state = new ScenarioObservationState();
  deps.before((parameter) => beginScenario(deps, state, parameter));
  deps.beforeStep((parameter) => beginStep(deps, state, parameter.pickleStep?.type));
  deps.afterStep((parameter) => endStep(deps, state, parameter));
  deps.after((parameter) => closeScenario(deps, state, identityOf(parameter)));
}

async function beginScenario(deps: ObservationDependencies, state: ScenarioObservationState, parameter: ScenarioHookParameter): Promise<void> {
  await deps.prepare?.();

  // Before any request, so the first one already carries the id.
  deps.beginScenario?.(identityOf(parameter));

  const inherited = deps.isSemanticStep !== undefined && isInheritedScenario(stepTexts(parameter), deps.isSemanticStep);
  state.begin(identityOf(parameter), parameter.pickle?.steps?.length ?? 0, inherited && formerStepFromTheAct(parameter, deps));
  // A project's Before hook runs after this one: what it performs sets the scenario up.
  enterStepPhase('given');
  const named = deps.effects.systemsFor(outcomeTexts(parameter), deps.matches, inherited);
  const declared = deps.watchedStates?.() ?? [];

  deps.observation.reset();
  // The whole corpus's journals too: otherwise the findings would be blind where they matter, the scenario that
  // produces an effect without ever observing it.
  const watched = [...named, ...statesHolding(named, declared), ...deps.effects.journals().filter((journal) => deps.declares?.(journal) ?? true), ...(deps.declaredJournals?.() ?? [])];
  const present = deps.watchedPresentStates?.() ?? [];
  deps.observation.watch(watched);
  deps.observation.openedPage.checkTheScreenOf(named);
  deps.observation.watchForHoles(declared, present);
  actsOf(deps).watch(watched, [...declared, ...present]);
}

async function beginStep(deps: ObservationDependencies, state: ScenarioObservationState, type: string | undefined): Promise<void> {
  // First: the marks this step takes must not reuse a read taken before the previous step wrote.
  deps.nextReadTurn?.();
  enterStepPhase(state.phaseOfStep(type));
  if (state.opensStepWindow()) {
    await deps.observeSteps?.beginScenario();
    await deps.staticMappings?.mark();
  }
  const isAction = type === 'Action';
  const move = state.enterStepOfKind(isAction);
  // A page the act opened may still be loading: an absence read there passed before the page showed anything.
  if (move === 'closes' && actsOf(deps).leavesAnOpenedPageLoading()) await deps.settlePage?.();
  actsOf(deps).enterStep(isAction);
  currentScreenReads.enterStep(state.stepRank);

  if (state.needsSeedBaseline(type)) {
    await deps.observation.baselineSeed();
    state.seedBaselineTaken();
  }

  if (isAction && !state.actBaselined) await baselineTheAct(deps, state);

  if (isAction && state.actBaselined) await deps.observation.markActStep();

  if (move === 'opens' && !deps.observation.idle) await deps.observation.enterActionGroup();
}

async function baselineTheAct(deps: ObservationDependencies, state: ScenarioObservationState): Promise<void> {
  assertAwaitedWritesStubbed();
  // A page a Given opened may still be loading: what it loads after the mark is not the act's.
  await deps.settlePage?.();
  // The seed window closes before the act mark: the Given diff first, then the pre-act fingerprint.
  await deps.observation.captureSeeded();
  await deps.observation.baselineSentinels();
  await deps.undeclaredTables?.baseline();
  await deps.undeclaredCalls?.baseline();
  // What the application reads during the act is the other half of the input, mirroring the seed.
  // Whatever step stubbed a query — a fact's `establish` included — names that partner as a
  // dependency of the act: without it, a partner stubbed outside a phrase passes for unread.
  for (const query of await deps.observation.baselineConsumed()) deps.effects.mention(query.name);
  state.actBaselineTaken();
}

/**
 * The last group is read here rather than in the `After`, which runs after the project's: a cleanup there (WireMock
 * emptying its journal) would erase the trace before it is read. `AfterStep` precedes every `After`.
 */
async function endStep(deps: ObservationDependencies, state: ScenarioObservationState, parameter: StepHookParameter): Promise<void> {
  const stepsLeft = state.stepEnded();
  const isLastStep = stepsLeft === 0;
  // A pickle that carries no step list leaves the count unknown, below zero.
  const stepCountUnknown = stepsLeft < 0;
  // Only the last step waits: a step that follows reads later anyway. The page first, since what it still sends may publish.
  if (isLastStep && state.scenario !== undefined) {
    await deps.settlePage?.();
    await deps.settleBuses?.(state.scenario);
  }
  const stopsTheScenario = parameter.result?.status !== 'PASSED';
  // Only the last reading is kept: taken at the last step, or at the one that stops the scenario,
  // since Cucumber runs no hook for the steps after it. An unknown step count reads at each.
  if (isLastStep || stepCountUnknown || stopsTheScenario) await readTheLastGroup(deps, state);
  // Before the project's After for the same reason as the last group: emptied there, the journal would hide a late
  // call, or fail the re-read and leave a stub never called unnamed. An unknown step count leaves it to the After.
  if (isLastStep || stopsTheScenario) await deps.observation.rereadUncalled(UNCALLED_GRACE_MS, deps.wait);
  await deps.observation.snapshotReaction();
  warnOfEarlyEmptiness(state, parameter);
  if (deps.observeSteps !== undefined) await endObservedStep(deps.observeSteps, state, parameter);
}

function warnOfEarlyEmptiness(state: ScenarioObservationState, parameter: StepHookParameter): void {
  const place = stepPlaceOf(parameter.gherkinDocument, parameter.pickleStep?.astNodeIds ?? []);
  const step = { line: place?.line ?? 0, text: parameter.pickleStep?.text ?? '' };
  earlyEmptinessLog.endStep(state.scenario, step, parameter.result?.status === 'PASSED');
}

async function readTheLastGroup(deps: ObservationDependencies, state: ScenarioObservationState): Promise<void> {
  if (!deps.observation.idle) await deps.observation.snapshotOpenGroup();
  await deps.observation.snapshotSentinels();
  if (state.actBaselined) {
    await deps.undeclaredTables?.snapshot();
    await deps.undeclaredCalls?.snapshot();
  }
  await deps.observation.snapshotConsumed();
}

async function endObservedStep(observing: StepObserving, state: ScenarioObservationState, parameter: StepHookParameter): Promise<void> {
  const place = stepPlaceOf(parameter.gherkinDocument, parameter.pickleStep?.astNodeIds ?? []);
  const phase = state.phaseOfStep(parameter.pickleStep?.type);
  await observing.endStep({ line: place?.line ?? 0, text: parameter.pickleStep?.text ?? '', phase, fromBackground: place?.fromBackground ?? false });
}

async function closeScenario(deps: ObservationDependencies, state: ScenarioObservationState, scenario: ScenarioIdentity): Promise<void> {
  state.close();
  const closing = { dependencies: deps, scenario, actBaselined: state.actBaselined, checksUnseen: state.checksUnseen, received: deps.observation.receivedEvents() };
  for (const finding of CLOSING_FINDINGS) await finding(closing);
  deps.observation.reset();
  deps.endScenario?.();
}

/** A former step before the When cannot check what the When wrote: only the steps from the act on can hide a check. */
function formerStepFromTheAct(parameter: ScenarioHookParameter, deps: ObservationDependencies): boolean {
  const steps = parameter.pickle?.steps ?? [];
  const act = steps.findIndex((step) => step.type === 'Action');
  return steps
    .slice(Math.max(act, 0))
    .map((step) => step.text ?? '')
    .some((text) => !(deps.isSemanticStep?.(text) ?? true) || deps.effects.playsFormerBody(text, deps.matches));
}

function stepTexts(parameter: ScenarioHookParameter): string[] {
  return (parameter.pickle?.steps ?? []).map((step) => step.text ?? '');
}

/**
 * Only Cucumber's `Outcome` step type (not the `Then.Result` operation): matching `Given` or `When` phrases would
 * snapshot systems nothing consults.
 */
function outcomeTexts(parameter: ScenarioHookParameter): string[] {
  return (parameter.pickle?.steps ?? [])
    .filter((step) => step.type === 'Outcome')
    .map((step) => step.text ?? '')
    .filter((text) => text !== '');
}

export function actsOf(deps: ObservationDependencies): ObservedFrontActs {
  return deps.frontActs ?? frontActs;
}
