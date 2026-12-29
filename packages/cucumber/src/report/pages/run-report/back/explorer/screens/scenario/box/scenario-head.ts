import { answeredFromOutputsOf, inputsLeftOf, isInputDown } from '../../../../../../../../model/judgements/project/outputs/command-returns';
import { domainText } from '../../../../../../../ui/text/domain-label';
import { catalogText, type ViewText, type CatalogText } from '../../../../../../../../support/view-text';
import { capitalizeFirst } from '../../../../../../../../support/text/capitalize-first';
import { defaultWaysOf } from '../../../../../../../../model/judgements/project/coverage/way-coverage';
import { isItsOwnCore, startingActorsOf, startingEventOf } from '../../../../../../../../model/scenario-start';
import type { Unobserved } from '../../../../../../../../model/facts/run/observed-run';
import { boxInputsOf } from './box-inputs';
import { payloadsOfOutput, strippedScenarioName, uncheckedChangesApartOf, unexpectedChangesOf, type BoxContext, type BoxCore, type BoxEffect, type BoxRun, type BoxScenario } from './box-stage';

export interface HeadScenario extends BoxScenario {
  readonly domain?: string;
  readonly line?: number;
  readonly emittedEvents?: readonly string[];
  readonly gherkin?: readonly {
    readonly text: string;
    readonly role?: string;
    readonly semantic?: boolean;
    readonly systems?: readonly { readonly key: string }[];
    readonly ways?: { readonly ways: readonly string[] };
  }[];
  /** The scenario as one of its ways ran it, or as it went on one stack: the page derives them. */
  readonly wayOf?: { readonly reference: HeadScenario; readonly way: string };
  readonly stackOf?: { readonly reference: HeadScenario; readonly stack: string };
}

export interface HeadRun extends BoxRun {
  readonly durationMs?: number;
  readonly unobserved?: readonly Unobserved[];
  readonly staticCalls?: readonly { readonly method: string; readonly path: string; readonly count: number; readonly operation?: string; readonly samples?: readonly string[] }[];
}

export interface ScenarioHead {
  readonly domain?: string;
  readonly coreKind: 'scenario' | 'useCase';
  readonly coreName: BoxCore['name'];
  readonly lede?: { readonly journey: readonly string[] } | { readonly name: string };
  readonly feature: string;
  readonly line?: number;
  readonly actors: readonly string[];
  readonly status?: string;
  readonly durationMs?: number;
  readonly flow: ScenarioFlow;
}

export interface ScenarioFlow {
  readonly read: number;
  readonly written: number;
  readonly potential: number;
}

export interface WayChip {
  /** The default ways of the steps that have several, joined; absent when none: « by default ». */
  readonly label: { readonly defaultWays: string } | { readonly byDefault: true } | { readonly way: string };
  readonly way: string;
  readonly status?: string;
  readonly on: boolean;
}

export interface StackChip {
  readonly stack: string;
  /** Absent for a stack that did not play the scenario: greyed, with the tags that left it out. */
  readonly status?: string;
  readonly tags?: string;
  readonly on: boolean;
}

export interface MatrixReading {
  readonly stacks: readonly string[];
  readonly scenarios: Readonly<Record<string, Readonly<Record<string, string>>>>;
  readonly filters: Readonly<Record<string, { readonly tags?: string }>>;
}

export type ScenarioView = 'box' | 'sequence' | 'replay';

export interface ViewChoice {
  readonly viewMode: ScenarioView;
  /** The run key of the scenario whose Box the reader asked for, the view chosen staying the same for the others. */
  readonly boxShownFor: string | null;
  readonly front: boolean;
  readonly hasReplay: boolean;
}

/** The header has room for the whole name: only an outline's values stay bounded, as in the label. */
function wholeScenarioNameOf(scenario: HeadScenario): string {
  const label = scenario.label || '';
  return (label.endsWith(']') ? label : scenario.scenario || label).replace(/^\[[^\]]*\]:\s*/, '');
}

export function scenarioHeadOf(
  scenario: HeadScenario,
  run: HeadRun | undefined,
  context: BoxContext & { readonly playedActions: readonly { readonly name: string; readonly domain: string }[] },
): ScenarioHead {
  const startingEvent = startingEventOf(scenario);
  const ownCore = isItsOwnCore(scenario);
  const triggerName = scenario.actions[0] || (startingEvent ?? '');
  const coreName: BoxCore['name'] = !ownCore && triggerName ? { text: triggerName } : { scenario: strippedScenarioName(scenario) };
  const shownCoreName = 'text' in coreName ? coreName.text : capitalizeFirst(coreName.scenario);
  const domain = ('text' in coreName ? context.playedActions.find((action) => action.name === coreName.text)?.domain : undefined) || scenario.domain;
  const journey = ownCore ? (scenario.journey ?? []) : [];
  const lede: ScenarioHead['lede'] = journey.length
    ? { journey }
    : shownCoreName === capitalizeFirst(strippedScenarioName(scenario))
      ? undefined
      : { name: wholeScenarioNameOf(scenario) };
  return {
    ...(domain ? { domain } : {}),
    coreKind: ownCore ? 'scenario' : 'useCase',
    coreName,
    ...(lede ? { lede } : {}),
    feature: scenario.feature ?? '',
    ...(scenario.line !== undefined ? { line: scenario.line } : {}),
    actors: startingActorsOf(scenario),
    ...(run?.status ? { status: run.status } : {}),
    ...(run && typeof run.durationMs === 'number' ? { durationMs: run.durationMs } : {}),
    flow: scenarioFlowOf(scenario, run, context),
  };
}

/** A declared write the run did not see wrote nothing. */
export function scenarioFlowOf(scenario: HeadScenario, run: HeadRun | undefined, context: BoxContext): ScenarioFlow {
  const effects = [...scenario.effects, ...(scenario.stateChanges ?? [])];
  const inputs = boxInputsOf(inputsLeftOf(scenario.inputs, answeredFromOutputsOf(scenario.inputs, effects)), run?.consumedQueries ?? [], run?.seededStates ?? []);
  const read =
    inputs.dependencies.filter(({ input, payloads }) => !(context.executed && !payloads.length && !isInputDown(input) && input.family === 'partner')).length +
    inputs.seeded.length +
    inputs.consumed.length +
    (run?.unmockedQueries ?? []).length;
  const observed = run?.observedEffects ?? [];
  const silent = run?.silentEffects ?? [];
  const notMigrated = run?.effectsWhileNotMigrated ?? [];
  const produced = (effect: BoxEffect): boolean =>
    !(context.executed && !payloadsOfOutput(observed, effect, context.systems).length && !payloadsOfOutput([...silent, ...notMigrated], effect, context.systems).length);
  const written =
    effects.filter(produced).length +
    uncheckedChangesApartOf(scenario, run, context).length +
    unexpectedChangesOf(notMigrated, effects, context.systems).length;
  return { read, written, potential: (run?.otherReactions ?? []).length };
}

/** The ways are switched on the reference stack: the other stacks show the scenario as it ran there. */
export function waysBarOf(
  scenario: HeadScenario,
  variantsOf: (reference: HeadScenario) => readonly { readonly way: string; readonly status?: string }[],
  statusOf: (reference: HeadScenario) => string | undefined,
  front: boolean,
): readonly WayChip[] {
  const reference = scenario.wayOf ? scenario.wayOf.reference : scenario;
  const variants = !scenario.stackOf && !front ? variantsOf(reference) : [];
  if (!variants.length) return [];
  const current = scenario.wayOf ? scenario.wayOf.way : '';
  const defaultWays = defaultWaysOf(reference.gherkin ?? []);
  const status = statusOf(reference);
  return [
    { label: defaultWays ? { defaultWays } : { byDefault: true }, way: '', ...(status ? { status } : {}), on: current === '' },
    ...variants.map((variant) => ({ label: { way: variant.way }, way: variant.way, ...(variant.status ? { status: variant.status } : {}), on: variant.way === current })),
  ];
}

/** A stack whose filter left the scenario out is shown, greyed. */
export function stacksBarOf(scenario: HeadScenario, matrix: MatrixReading | undefined, runKeyOfReference: (reference: HeadScenario) => string): readonly StackChip[] {
  if (!matrix) return [];
  const reference = scenario.stackOf ? scenario.stackOf.reference : scenario.wayOf ? scenario.wayOf.reference : scenario;
  const row = matrix.scenarios[runKeyOfReference(reference)] ?? {};
  const current = scenario.stackOf ? scenario.stackOf.stack : matrix.stacks[0];
  return matrix.stacks.map((stack) => {
    const status = row[stack];
    return status === undefined ? { stack, tags: matrix.filters[stack]?.tags ?? '', on: false } : { stack, status, on: stack === current };
  });
}

/** A front app in a browser emits no trace: its sequence would be empty. */
export function offersSequenceView(front: boolean): boolean {
  return !front;
}

/** A view the scenario cannot show falls back to the Box, without losing the preference: the next one may. */
export function shownViewOf(choice: ViewChoice, runKey: string): ScenarioView {
  return (choice.viewMode === 'sequence' && !offersSequenceView(choice.front)) || choice.boxShownFor === runKey ? 'box' : choice.viewMode;
}

/** What the address says is what is drawn: a replay the scenario lacks is not one. */
export function drawnViewOf(choice: ViewChoice, runKey: string): ScenarioView {
  const shownView = shownViewOf(choice, runKey);
  return shownView === 'replay' && !choice.hasReplay ? 'box' : shownView;
}

export interface HeadLabels {
  readonly readableLabel: (identifier: string) => string;
  readonly statusSaid: (status: string) => ViewText;
  readonly pageLabel: (route: string) => string;
}

/** What the head of a scenario shows, every text decided. */
export interface ScenarioHeadScreen {
  readonly eyebrow: ViewText;
  readonly title: string;
  readonly lede: string | null;
  readonly where: string;
  readonly playedBy: { readonly label: CatalogText; readonly actors: string } | null;
  /** What the run could not see of its systems, each in a sentence. */
  readonly unobserved: readonly CatalogText[];
  readonly status: { readonly status: string; readonly label: ViewText; readonly duration: string | null } | null;
  readonly flow: { readonly read: number; readonly written: number; readonly potential: { readonly count: number; readonly title: CatalogText } | null; readonly label: CatalogText };
}

export interface BarStatus {
  readonly status: string;
  readonly label: ViewText;
}

export interface WaysBarScreen {
  readonly label: CatalogText;
  readonly chips: readonly { readonly way: string; readonly label: ViewText; readonly on: boolean; readonly status: BarStatus | null }[];
}

export interface StacksBarScreen {
  readonly label: CatalogText;
  readonly chips: readonly { readonly stack: string; readonly on: boolean; readonly played: boolean; readonly status: string | null; readonly title: ViewText }[];
}

// A bus that cannot tell is so for the whole run: the top of the report says it once, no scenario repeats it.
const UNOBSERVED_TEXTS = { channelRefused: 'scenario.head.unobserved.channelRefused', busLate: 'scenario.head.unobserved.busLate', viewBuiltLate: 'scenario.head.unobserved.viewBuiltLate' } as const;

/** The views that read one refused channel in a single sentence: the connection is one, and so is its refusal. */
function oncePerCause(unobserved: readonly Unobserved[]): Unobserved[] {
  const refused = unobserved.filter(({ reason }) => reason === 'channelRefused');
  const causes = [...new Set(refused.map(({ cause }) => cause))];
  const grouped = causes.map((cause): Unobserved => ({ ...refused.find((fact) => fact.cause === cause)!, system: refused.filter((fact) => fact.cause === cause).map(({ system }) => system).join(', ') }));
  return [...grouped, ...unobserved.filter(({ reason }) => reason !== 'channelRefused')];
}

function durationText(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}

// The labels are given, not imported: the page, which declares these functions too, knows no import.
export function scenarioHeadScreenOf(
  scenario: HeadScenario,
  run: HeadRun | undefined,
  context: BoxContext & { readonly playedActions: readonly { readonly name: string; readonly domain: string }[] },
  labels: HeadLabels,
): ScenarioHeadScreen {
  const head = scenarioHeadOf(scenario, run, context);
  const coreKind: CatalogText = { key: head.coreKind === 'scenario' ? 'box.core.scenario' : 'box.core.useCase' };
  const domainSaid: ViewText | undefined = head.domain ? domainText(head.domain, labels.readableLabel) : undefined;
  const actors = head.actors.map(capitalizeFirst).join(', ');
  const flow = head.flow;
  return {
    eyebrow: domainSaid === undefined ? coreKind : catalogText('scenario.head.eyebrow', { domain: domainSaid, kind: coreKind }),
    title: 'text' in head.coreName ? head.coreName.text : capitalizeFirst(head.coreName.scenario),
    lede: !head.lede ? null : 'journey' in head.lede ? head.lede.journey.map(labels.pageLabel).join(' › ') : capitalizeFirst(head.lede.name),
    where: `${head.feature}:${head.line}`,
    playedBy: actors ? { label: { key: 'scenario.head.playedBy' }, actors } : null,
    unobserved: oncePerCause(run?.unobserved ?? []).flatMap(({ reason, system, cause = '', waitedMs = 0 }) => (reason === 'busUnverified' ? [] : [catalogText(UNOBSERVED_TEXTS[reason], { system, cause, waitedMs })])),
    status: head.status ? { status: head.status, label: labels.statusSaid(head.status), duration: head.durationMs !== undefined ? durationText(head.durationMs) : null } : null,
    flow: {
      read: flow.read,
      written: flow.written,
      potential: flow.potential ? { count: flow.potential, title: { key: 'scenario.head.potential', params: { count: flow.potential } } } : null,
      label: { key: !flow.potential ? 'scenario.head.flow' : flow.written ? 'scenario.head.flowWithPotential' : 'scenario.head.flowPotential' },
    },
  };
}

export function waysBarScreenOf(chips: readonly WayChip[], statusSaid: (status: string) => ViewText): WaysBarScreen | null {
  if (chips.length === 0) return null;
  return {
    label: { key: 'front.scenario.ways' },
    chips: chips.map((chip) => ({
      way: chip.way,
      label: 'defaultWays' in chip.label ? chip.label.defaultWays : 'byDefault' in chip.label ? { key: 'ways.byDefault' } : chip.label.way,
      on: chip.on,
      status: chip.status ? { status: chip.status, label: statusSaid(chip.status) } : null,
    })),
  };
}

export function stacksBarScreenOf(chips: readonly StackChip[], statusSaid: (status: string) => ViewText): StacksBarScreen {
  return {
    label: { key: 'explore.stacks' },
    chips: chips.map((chip) => ({
      stack: chip.stack,
      on: chip.on,
      played: chip.status !== undefined,
      status: chip.status ?? null,
      title: chip.status !== undefined ? statusSaid(chip.status) : { key: 'explore.stackNotPlayed', params: { stack: chip.stack, tags: chip.tags ?? '' } },
    })),
  };
}
