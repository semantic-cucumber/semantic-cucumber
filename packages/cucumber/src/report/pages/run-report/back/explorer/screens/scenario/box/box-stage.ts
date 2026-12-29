import { reachedItsChecks } from '../../../../../../../../model/judgements/project/migration/unverified-effects';
import type { ScenarioResponse } from '../../../../../../../../model/judgements/project/scenario-response';
import type { PayloadEffect } from '../payload/payload-view';
import { answerPayloadsOf, judgedCodesOf } from './box-answer';
import { namesSystem } from '../../../../../../../../model/dependencies/system-names';
import { isItsOwnCore, startingActorsOf, startingEventOf, type StartedBy } from '../../../../../../../../model/scenario-start';
import { httpCodeToneOf, type HttpCodeTone } from '../../../../../../../ui/http-code-tone';
import { runKeyOf } from '../../../../../../../../vocabulary/scenario-identity';
import type { SystemDown } from '../../../../../../../../model/dependencies/dependency-outage';
import type { CatalogText } from '../../../../../../../../support/view-text';
import { boxFailuresOf, boxInputsOf, downTileKey, type BoxFailures } from './box-inputs';
import { answeredFromOutputsOf, inputsLeftOf, isInputDown, returnsOf, type DeclaredDependency } from '../../../../../../../../model/judgements/project/outputs/command-returns';
import { isPutDown, type BoxReturn } from './box-returns';

export type { BoxReturn } from './box-returns';
import { absenceCheckOf, outputCheckOf, type OutputCheck } from '../../../../../../../../model/judgements/project/outputs/output-check';
import { madeByOperation, madeUnderKey, shownOnItsOutput } from '../../../../../../../../model/judgements/project/outputs/operation-output';

export interface BoxSystemReading {
  readonly name: string;
  readonly family?: string;
}

export interface BoxApiReading {
  readonly system: string;
  readonly backend?: string;
  readonly view: string;
  readonly endpoints?: readonly { readonly key: string; readonly operation: string; readonly description?: string }[];
}

export interface BoxSample {
  readonly system: string;
  readonly systemKey?: string;
  readonly systemName?: string;
  readonly partsRead?: readonly string[];
  readonly samples?: readonly string[];
  /** On a read of the screen: the rank of the step that read it. */
  readonly step?: number;
}

export interface BoxRun {
  readonly status?: string;
  readonly response?: ScenarioResponse;
  readonly steps?: readonly { readonly text: string; readonly status: string }[];
  readonly observedEffects?: readonly BoxSample[];
  /** What a state check of the screen read: the output as shown, with no change to measure. */
  readonly screenReads?: readonly BoxSample[];
  readonly silentEffects?: readonly BoxSample[];
  /** What moved after the When of a scenario not migrated yet: former steps may have checked it, unseen. */
  readonly effectsWhileNotMigrated?: readonly BoxSample[];
  readonly consumedQueries?: readonly (BoxSample & { readonly kind?: 'query' | 'command' })[];
  readonly seededStates?: readonly BoxSample[];
  readonly unmockedQueries?: readonly { readonly operation: string; readonly samples?: readonly string[] }[];
  readonly receivedEvents?: readonly { readonly id: string; readonly samples?: readonly string[] }[];
  readonly otherReactions?: readonly BoxSample[];
  readonly undeclaredTables?: readonly { readonly database: string; readonly table: string }[];
  readonly requests?: readonly { readonly method: string; readonly path: string }[];
}

export interface BoxEffect {
  readonly system: string;
  readonly family: string;
  readonly label: string;
  readonly op?: string;
  readonly key?: string;
}

export interface BoxScenario {
  readonly key?: string;
  readonly feature?: string;
  readonly scenario?: string;
  readonly label?: string;
  readonly actions: readonly string[];
  readonly actors: readonly string[];
  readonly startedBy?: StartedBy;
  readonly events?: readonly string[];
  readonly inputs: readonly (DeclaredDependency & { readonly family: string; readonly failing?: boolean; readonly unverifiedOrigin?: true })[];
  readonly effects: readonly BoxEffect[];
  readonly stateChanges?: readonly BoxEffect[];
  readonly absences?: readonly BoxEffect[];
  readonly outcomes: readonly string[];
  readonly failures: readonly SystemDown[];
  readonly journey?: readonly string[];
  readonly gherkin?: readonly { readonly text: string; readonly role?: string; readonly semantic?: boolean; readonly systems?: readonly { readonly key: string }[] }[];
}

export interface BoxContext {
  readonly systems: readonly BoxSystemReading[];
  readonly apis: readonly BoxApiReading[];
  readonly actorKinds: Readonly<Record<string, string>>;
  /** A front corpus: a push it observes is what the page sent. */
  readonly front: boolean;
  /** Whether the report has a run at all: without one, nothing is known of what was produced. */
  readonly executed: boolean;
  /** The requests of the scenarios the incomplete view measured, by run key: a draft's trigger. */
  readonly draftRequests: Readonly<Record<string, readonly { readonly method: string; readonly path: string; readonly useCase?: string }[]>>;
  /** The explorer says the scenario in its header: the core then leaves its name out. */
  readonly headed: boolean;
  /** The Box of another service's scenario, inside this one's. */
  readonly inline?: boolean;
}

export interface TileHeading {
  /** An API's backend, capitalized by the page. */
  readonly backend?: string;
  readonly title?: string;
  readonly sub: string;
  readonly operation?: string;
  readonly description?: string;
}

export type TileState = 'plain' | 'down' | 'notProduced' | 'failed' | 'unplayed' | 'unasserted' | 'observed' | 'notMigrated' | 'otherReaction' | 'seeded' | 'read' | 'undeclared' | 'undeclaredOther' | 'unmocked';

/** A catalog text; a label the page words through its system labels; or a text shown as it is. */
export type TileLabel = CatalogText | { readonly systemLabel: string } | { readonly text: string };

export interface BoxTile {
  readonly kind: 'tile';
  readonly family: string;
  readonly system: string;
  readonly heading: TileHeading;
  readonly label: TileLabel;
  readonly state: TileState;
  readonly payloads: readonly unknown[];
  /** The table or facet an expected write names, finer than its system: two writes to one database are two keys. */
  readonly key?: string;
}

export interface AbsenceTile {
  readonly kind: 'absence';
  readonly family: string;
  readonly system: string;
  readonly heading: TileHeading;
  readonly label: string;
  readonly check: OutputCheck;
}

export type BoxTrigger =
  | { readonly actors: readonly { readonly name: string; readonly kind?: string }[] }
  | { readonly event: string; readonly payloads?: readonly unknown[] }
  | { readonly requests: readonly { readonly method: string; readonly path: string; readonly useCase?: string }[] }
  | { readonly unknownActor: true };

export interface BoxCore {
  readonly kind: 'scenario' | 'useCase' | 'inline';
  /** An action or an event as it is; a scenario's name stripped of its `[…]:` prefix, capitalized by the page. */
  readonly name: { readonly text: string } | { readonly scenario: string };
  readonly sub?: { readonly journey: readonly string[] } | { readonly route: string } | { readonly scenario: string };
  /** The When and Then steps the analysis cannot read: a draft. */
  readonly drafts: number;
}

export interface BoxStage {
  readonly trigger: BoxTrigger;
  /** Empty: « no input ». */
  readonly inputs: readonly BoxTile[];
  /** Empty: « no side effect ». */
  readonly outputs: readonly (BoxTile | AbsenceTile)[];
  readonly returns: readonly BoxReturn[];
  readonly core: BoxCore;
  readonly outcomes: readonly { readonly code: string; readonly tone: HttpCodeTone }[];
  readonly unexpected?: { readonly expected: readonly string[]; readonly received: string };
  readonly unanswered?: { readonly expected: readonly string[] };
  readonly answer?: readonly PayloadEffect[];
  /** Triggered by an event without an actor: no arrow back to a caller. */
  readonly eventTriggered: boolean;
}

/** The family the model declared for the system comes first: guessed from the name, a bus or a cache passed for an external API. */
export function familyOfSystemName(name: string, systems: readonly BoxSystemReading[]): string {
  const declared = systems
    .filter((system) => system.family && (name === system.name || name.startsWith(`${system.name}:`) || name.startsWith(`${system.name}.`) || name.startsWith(`${system.name} → `)))
    .sort((left, right) => right.name.length - left.name.length)[0]?.family;
  if (declared) return declared;
  if (name.startsWith('mail:')) return 'mail';
  if (name.startsWith('db:')) return 'database';
  if (name.startsWith('bus:')) return 'event';
  if (name.startsWith('cache:')) return 'cache';
  if (name.startsWith('ws:') || systems.some((system) => system.family === 'push' && name.startsWith(`${system.name}:`))) return 'push';
  if (name.startsWith('dom:')) return 'ui';
  return /event|publish/i.test(name) ? 'event' : 'partner';
}

/** « A / A.facet » folds to « A.facet »; a DOM subject reads by its selector, its route being context, not identity. */
function shortSystemName(name: string): string {
  if (name.startsWith('dom:')) {
    const selector = name.lastIndexOf('::');
    return selector >= 0 ? name.slice(selector + 2) : name.slice(4);
  }
  const facet = name.indexOf(' / ');
  return facet >= 0 && name.slice(facet + 3).startsWith(name.slice(0, facet)) ? name.slice(facet + 3) : name;
}

/** Without the family prefix, the icon and the type carrying it already; an API by its backend and its view. */
export function tileHeadingOf(name: string, apis: readonly BoxApiReading[]): TileHeading {
  for (const api of apis) {
    if (!api.backend) continue;
    if (api.system === name) return { backend: api.backend, sub: api.view };
    const endpoint = (api.endpoints ?? []).find((each) => each.key === name);
    if (endpoint) return { backend: api.backend, sub: api.view, operation: endpoint.operation, ...(endpoint.description ? { description: endpoint.description } : {}) };
  }
  const short = shortSystemName(name);
  const stripped = /^(?:db|mail|kafka|bus|cache|ws|dom):(.+)$/.exec(short);
  const body = stripped ? (stripped[1] ?? '') : short;
  const dot = body.indexOf('.');
  return dot >= 0 ? { title: body.slice(0, dot), sub: body.slice(dot + 1) } : { title: body, sub: '' };
}

function headingTitleOf(heading: TileHeading): string {
  return heading.backend ?? heading.title ?? '';
}

/** How each step went: the run keeps them for a scenario that did not pass; one that passed passed them all. */
export function stepOutcomesOf(scenario: BoxScenario, run: BoxRun | undefined): readonly { readonly text: string; readonly status: string }[] {
  if (!run) return [];
  if (run.steps) return run.steps;
  return run.status === 'passed' ? (scenario.gherkin ?? []).map((step) => ({ text: step.text, status: 'passed' })) : [];
}

export function outcomeOfLine(
  outcomes: readonly { readonly text: string; readonly status: string }[],
  text: string,
  index: number,
): { readonly text: string; readonly status: string } | undefined {
  const atRank = outcomes[index];
  return atRank && atRank.text === text ? atRank : outcomes.find((outcome) => outcome.text === text);
}

export function failedSystemKeysOf(scenario: BoxScenario, run: BoxRun | undefined): string[] {
  const outcomes = stepOutcomesOf(scenario, run);
  return (scenario.gherkin ?? []).flatMap((step, index) =>
    outcomeOfLine(outcomes, step.text, index)?.status === 'failed' ? (step.systems ?? []).map((system) => system.key) : [],
  );
}

/** How the steps that check a system went: a Given seeding it or a When writing it checks nothing of it. */
export function checkingStepStatusesOf(scenario: BoxScenario, run: BoxRun | undefined, system: string, key: string | undefined): string[] {
  const outcomes = stepOutcomesOf(scenario, run);
  return (scenario.gherkin ?? []).flatMap((step, index) =>
    step.role !== 'context' && step.role !== 'action' && namesSystem((step.systems ?? []).map((named) => named.key), system, key)
      ? [outcomeOfLine(outcomes, step.text, index)?.status ?? 'unknown']
      : [],
  );
}

function topicTailOf(name: string): string {
  return (name || '').split(':').pop() ?? '';
}

/**
 * The observed payloads that come back to an output tile. The run names a bus's observable (`kafka:order`), the analysis
 * the system (`bus:order`): an event reconciles by its topic, a generic emission or push by its family, lest an effect
 * well measured read « not produced ».
 */
export function payloadsOfOutput(observed: readonly BoxSample[], effect: BoxEffect, systems: readonly BoxSystemReading[]): BoxSample[] {
  return observed.filter((sample) => {
    if (effect.key) return sample.system === effect.key || sample.systemKey === effect.key || madeUnderKey(sample, effect.key);
    if (effect.op) return madeByOperation(sample, effect.system, effect.op);
    return (
      sample.system === effect.system ||
      sample.systemKey === effect.system ||
      sample.system.startsWith(`${effect.system}:`) ||
      sample.system.startsWith(`${effect.system} → `) ||
      (effect.family === 'event' && topicTailOf(sample.system) === topicTailOf(effect.system)) ||
      ((effect.family === 'push' || effect.family === 'event') && familyOfSystemName(sample.system, systems) === effect.family)
    );
  });
}

/** The event a message on a bus carries, by the `type` of its envelope: what a reader looks for, not the bus. */
function publishedEventOf(sample: BoxSample): string | undefined {
  for (const text of sample.samples ?? []) {
    try {
      const message = JSON.parse(text) as { type?: unknown } | null;
      if (message && typeof message.type === 'string') return message.type;
    } catch {
      continue;
    }
  }
  return undefined;
}

export function strippedScenarioName(scenario: BoxScenario): string {
  return (scenario.label || '').replace(/^\[[^\]]*\]:\s*/, '');
}

export function boxStageOf(scenario: BoxScenario, run: BoxRun | undefined, context: BoxContext): BoxStage {
  const reading = stageReadingOf(scenario, run, context);
  const eventTriggered = startingEventOf(scenario) !== undefined;
  return {
    trigger: boxTriggerOf(scenario, run, context),
    inputs: inputTilesOf(reading),
    outputs: outputTilesOf(reading),
    returns: returnsOf(reading.effects, reading.answeredFromOutputs, (system) => isPutDown(reading.down, reading.answeredFromOutputs, system), (effect) => payloadsOfOutput([...reading.observed, ...reading.silent], effect, context.systems)),
    core: boxCoreOf(scenario, run, context),
    outcomes: scenario.outcomes.map((code) => ({ code, tone: httpCodeToneOf(code) })),
    ...judgedCodesOf(run?.response),
    ...withAnswer(answerPayloadsOf(run?.response)),
    eventTriggered,
  };
}

function withAnswer(answer: readonly PayloadEffect[] | undefined): Pick<BoxStage, 'answer'> {
  return answer === undefined ? {} : { answer };
}

type TileOf = (family: string, system: string, label: TileLabel, state: TileState, payloads: readonly unknown[], heading?: TileHeading) => BoxTile;

/** What the tiles of a stage read: the scenario, what its run saw, and where it broke. */
interface StageReading {
  readonly scenario: BoxScenario;
  readonly run: BoxRun | undefined;
  readonly context: BoxContext;
  readonly inline: boolean;
  readonly observed: readonly BoxSample[];
  readonly silent: readonly BoxSample[];
  readonly notMigrated: readonly BoxSample[];
  readonly failedKeys: readonly string[];
  readonly effects: readonly BoxEffect[];
  readonly down: BoxFailures;
  /** The systems whose stubbed commands come back from their output rather than stand among the inputs. */
  readonly answeredFromOutputs: ReadonlySet<string>;
  readonly tile: TileOf;
  readonly familyOf: (name: string) => string;
}

function stageReadingOf(scenario: BoxScenario, run: BoxRun | undefined, context: BoxContext): StageReading {
  const inline = context.inline === true;
  const silent = run?.silentEffects ?? [];
  const effects = [...scenario.effects, ...(scenario.stateChanges ?? [])];
  return {
    scenario,
    run,
    context,
    inline,
    observed: [...(run?.observedEffects ?? []), ...(run?.screenReads ?? [])],
    silent,
    notMigrated: run?.effectsWhileNotMigrated ?? [],
    failedKeys: inline ? [] : failedSystemKeysOf(scenario, run),
    effects,
    down: boxFailuresOf(
      scenario,
      effects.map((effect) => effect.system),
      [...silent.map((effect) => effect.systemKey || effect.system), ...(scenario.absences ?? []).map((absence) => absence.system)],
    ),
    answeredFromOutputs: answeredFromOutputsOf(scenario.inputs, effects),
    tile: (family, system, label, state, payloads, heading) => ({ kind: 'tile', family, system, heading: heading ?? tileHeadingOf(system, context.apis), label, state, payloads }),
    familyOf: (name) => familyOfSystemName(name, context.systems),
  };
}

function inputTilesOf(reading: StageReading): BoxTile[] {
  const { scenario, run, context, tile, familyOf } = reading;
  const read = boxInputsOf(inputsLeftOf(scenario.inputs, reading.answeredFromOutputs), run?.consumedQueries ?? [], run?.seededStates ?? []);
  const dependencies = read.dependencies.map(({ input, payloads }) => {
    if (isInputDown(input)) return tile(input.family, input.system, { key: downTileKey(scenario, input.system) }, 'down', payloads);
    if (input.unverifiedOrigin === true) return tile(input.family, input.system, { key: 'box.calledDuringTheEvent', params: { operations: (input.ops ?? []).join(' · ') } }, 'otherReaction', payloads);
    if (context.executed && !payloads.length && input.family === 'partner') return tile(input.family, input.system, { key: 'box.unconsumed' }, 'notProduced', payloads);
    return tile(input.family, input.system, { text: (input.ops ?? []).join(' · ') }, 'plain', payloads);
  });
  return [
    ...dependencies,
    ...read.seeded.map((state) => tile(familyOf(state.system), state.system, { key: 'box.seededGiven' }, 'seeded', [state])),
    ...read.consumed.map((call) => tile(familyOf(call.system), call.system, { key: 'box.queryRead' }, 'read', [call])),
    ...(run?.unmockedQueries ?? []).map((call) => tile(familyOf(call.operation), call.operation, { key: 'box.unmocked' }, 'unmocked', [{ system: call.operation, samples: call.samples }])),
  ];
}

function outputTilesOf(reading: StageReading): (BoxTile | AbsenceTile)[] {
  const { scenario, run, inline, effects, down, tile, familyOf } = reading;
  const receivedEvent = (run?.receivedEvents ?? []).length > 0;
  return [
    ...effects.map((effect) => keyed(expectedOutputOf(reading, effect), effect.key)),
    ...down.added.map((failure) => tile(failure.family, failure.system, { key: downTileKey(scenario, failure.system) }, 'down', [])),
    ...silentApartOf(reading).map((effect) => unassertedOutputOf(reading, effect)),
    ...notMigratedOutputsOf(reading),
    ...(scenario.absences ?? []).map((absence): AbsenceTile => ({
      kind: 'absence',
      family: absence.family,
      system: absence.system,
      heading: tileHeadingOf(absence.system, reading.context.apis),
      label: absence.label,
      check: absenceCheckOf(inline ? [] : checkingStepStatusesOf(scenario, run, absence.system, absence.key), run?.status),
    })),
    ...(inline ? [] : (run?.otherReactions ?? []).map((reaction) => tile(familyOf(reaction.system), reaction.system, { key: 'box.otherReaction' }, 'otherReaction', [reaction]))),
    ...(run?.undeclaredTables ?? []).map((table) =>
      tile('database', table.table, { key: 'box.undeclaredTable' }, receivedEvent ? 'undeclaredOther' : 'undeclared', [], { title: table.table, sub: table.database }),
    ),
  ];
}

function keyed(tile: BoxTile, key: string | undefined): BoxTile {
  return key === undefined ? tile : { ...tile, key };
}

function expectedOutputOf(reading: StageReading, effect: BoxEffect): BoxTile {
  const { scenario, context, inline, observed, silent, notMigrated, tile } = reading;
  const { systems, apis } = context;
  const payloads = payloadsOfOutput(observed, effect, systems);
  if (isPutDown(reading.down, reading.answeredFromOutputs, effect.system)) return tile(effect.family, effect.system, { key: downTileKey(scenario, effect.system) }, 'down', payloads);
  const notProduced = context.executed && !payloads.length && !payloadsOfOutput([...silent, ...notMigrated], effect, systems).length;
  if (inline) return tile(effect.family, effect.system, notProduced ? { key: 'box.notProduced' } : { systemLabel: effect.label }, notProduced ? 'notProduced' : 'plain', payloads);
  const unchecked = uncheckedOnlyOf(reading, effect);
  if (unchecked.length > 0 && !checkedBySteps(reading, effect)) return tile(effect.family, effect.system, ...uncheckedLookOf(reading.run), unchecked);
  const { label, state } = expectedOutputLookOf(reading, effect, notProduced);
  const messages =
    effect.family === 'push'
      ? [...new Set(payloads.filter((sample) => sample.system.startsWith(`${effect.system}:`)).map((sample) => sample.system.slice(effect.system.length + 1)))]
      : [];
  const heading = messages.length ? { title: messages.join(', '), sub: headingTitleOf(tileHeadingOf(effect.system, apis)) } : undefined;
  return tile(effect.family, effect.system, label, state, payloads.length > 0 ? payloads : unchecked, heading);
}

/** A produced output is only as checked as the steps that check it: one stopped before them leaves it unchecked. */
function expectedOutputLookOf({ scenario, run, context, failedKeys }: StageReading, effect: BoxEffect, notProduced: boolean): { readonly label: TileLabel; readonly state: TileState } {
  if (notProduced) return namesSystem(failedKeys, effect.system, effect.key) ? { label: { key: 'box.expectedNotProduced' }, state: 'failed' } : { label: { key: 'box.notProduced' }, state: 'notProduced' };
  const check = context.executed ? outputCheckOf(checkingStepStatusesOf(scenario, run, effect.system, effect.key)) : undefined;
  if (check === 'broken') return { label: { key: 'box.producedCheckFailed' }, state: 'failed' };
  if (check === 'unplayed') return { label: { key: 'box.producedUnplayed' }, state: 'unplayed' };
  return { label: effect.family === 'push' && context.front ? { key: 'box.sentByPage' } : { systemLabel: effect.label }, state: 'plain' };
}

/** The changes of a scenario not migrated yet that no expected output of its When already accounts for. */
export function unexpectedChangesOf(changes: readonly BoxSample[], effects: readonly BoxEffect[], systems: readonly BoxSystemReading[]): BoxSample[] {
  return changes.filter((change) => !effects.some((effect) => payloadsOfOutput([change], effect, systems).length > 0));
}

function notMigratedOutputsOf({ notMigrated, effects, context, tile, familyOf }: StageReading): BoxTile[] {
  return unexpectedChangesOf(notMigrated, effects, context.systems).map((change) => tile(familyOf(change.system), change.system, { key: 'box.observedNotMigrated' }, 'notMigrated', [change]));
}

function unassertedOutputOf({ run, context, tile, familyOf }: StageReading, effect: BoxSample): BoxTile {
  const family = familyOf(effect.system);
  const published = family === 'event' ? publishedEventOf(effect) : undefined;
  const heading = published === undefined ? undefined : { title: published, sub: headingTitleOf(tileHeadingOf(effect.system, context.apis)) };
  return tile(family, effect.system, ...uncheckedLookOf(run), [effect], heading);
}

function uncheckedLookOf(run: BoxRun | undefined): [TileLabel, TileState] {
  return reachedItsChecks(run) ? [{ key: 'box.observedNotAsserted' }, 'unasserted'] : [{ key: 'box.observed' }, 'observed'];
}

/**
 * The unchecked changes that alone show an expected output produced: drawn on its tile, not a second time beside it.
 * An output a step measured keeps them apart, lest an unchecked change of the same family pass for checked.
 */
function uncheckedOnlyOf({ observed, silent, context, inline, down, answeredFromOutputs }: StageReading, effect: BoxEffect): BoxSample[] {
  if (inline || isPutDown(down, answeredFromOutputs, effect.system) || payloadsOfOutput(observed, effect, context.systems).length > 0) return [];
  return silent.filter((change) => shownOnItsOutput(change, effect));
}

/** The unchecked changes the Box draws on tiles of their own: those no expected output already shows. */
export function uncheckedChangesApartOf(scenario: BoxScenario, run: BoxRun | undefined, context: BoxContext): BoxSample[] {
  return silentApartOf(stageReadingOf(scenario, run, context));
}

function silentApartOf(reading: StageReading): BoxSample[] {
  const shown = new Set(reading.effects.flatMap((output) => uncheckedOnlyOf(reading, output)));
  return reading.silent.filter((effect) => !shown.has(effect));
}

function checkedBySteps({ scenario, run, context }: StageReading, effect: BoxEffect): boolean {
  return context.executed && outputCheckOf(checkingStepStatusesOf(scenario, run, effect.system, effect.key)) !== undefined;
}

function boxTriggerOf(scenario: BoxScenario, run: BoxRun | undefined, context: BoxContext): BoxTrigger {
  const actors = startingActorsOf(scenario);
  if (actors.length) return { actors: actors.map((name) => ({ name, ...(context.actorKinds[name] ? { kind: context.actorKinds[name] } : {}) })) };
  const event = startingEventOf(scenario);
  if (event !== undefined) {
    const received = (run?.receivedEvents ?? []).find((each) => each.id === event);
    return received?.samples && received.samples.length ? { event, payloads: [{ system: event, summary: { key: 'box.messageReceived' }, samples: received.samples }] } : { event };
  }
  const requests = context.draftRequests[runKeyOf(scenario)] ?? [];
  return requests.length ? { requests } : { unknownActor: true };
}

function boxCoreOf(scenario: BoxScenario, run: BoxRun | undefined, context: BoxContext): BoxCore {
  const drafts = (scenario.gherkin ?? []).filter((step) => (step.role === 'action' || step.role === 'outcome') && !step.semantic).length;
  const triggerName = scenario.actions[0] || (startingEventOf(scenario) ?? '');
  const name: BoxCore['name'] = triggerName ? { text: triggerName } : { scenario: strippedScenarioName(scenario) };
  if (context.inline) return { kind: 'inline', name, sub: { scenario: strippedScenarioName(scenario) }, drafts };
  const ownCore = isItsOwnCore(scenario);
  const journey = ownCore ? (scenario.journey ?? []) : [];
  const request = run?.requests?.[0];
  const sub: BoxCore['sub'] = journey.length
    ? { journey }
    : request
      ? { route: `${request.method} ${request.path}` }
      : context.headed
        ? undefined
        : { scenario: strippedScenarioName(scenario) };
  return { kind: ownCore ? 'scenario' : 'useCase', name: ownCore ? { scenario: strippedScenarioName(scenario) } : name, ...(sub ? { sub } : {}), drafts };
}
