import { localDateTime } from '../../../workspace/registry/local-date-time';
import path from 'node:path';
import type { MessageKey, Translator } from '../../../i18n';
import { reachedItsChecks, unjudgedEffectsOf, unverifiedEffectsOf } from '../../../model/judgements/project/migration/unverified-effects';
import { madeByOperation, shownOnItsOutput } from '../../../model/judgements/project/outputs/operation-output';
import { writtenKeywordsOf } from '../../../model/written-keywords';
import { isItsOwnCore, startingActorsOf, startingEventOf } from '../../../model/scenario-start';
import { answeredFromOutputsOf, inputsLeftOf, isInputDown, readsCall, returnsOf, type CommandReturn } from '../../../model/judgements/project/outputs/command-returns';
import { capitalizeFirst } from '../../../support/text/capitalize-first';
import type { EditorProject, ResolvedStep } from '../workspace/editor-project';
import { readScenarioRunLines } from '../workspace/feature-steps';
import type { BoxAnswer, BoxPart, BoxRequest, BoxStep, BoxView, Intention, ViewBadge, ViewText } from '../protocol';
import { readable, readExchange } from '../runs/run-payloads';
import { featureTextOf, runAtLine } from '../runs/run-at-line';
import { actorIntention, durationOf, revealLink, splitTarget, translateOr } from './view-texts';
import { describeChange } from './change-said';
import { scenarioResponseOf, type JudgedRun } from '../../../model/judgements/project/scenario-response';
import type { DeclaredUse, FoundRun, MeasuredSystem, RunExecution, RunModels, RunScenario } from '../runs/run-models';
import { systemOwner } from '../workspace/system-owner';
import { owns } from '../../../vocabulary/system-ownership';

type CardState = 'normal' | 'notProduced' | 'failed' | 'unchecked' | 'absence';

const CARD_INTENTIONS: Readonly<Record<CardState, Intention>> = { normal: 'system', notProduced: 'notRun', failed: 'failed', unchecked: 'unchecked', absence: 'absence' };

/**
 * One scenario's Box (`file:line`), as the newest run that played it measured it: its triggers, its inputs with what
 * the run read or seeded, its use case, its outputs with what the run observed, its exchanges and its steps.
 */
export function boxView(project: EditorProject, target: string, runs: RunModels, translate: Translator): BoxView {
  const [relative, line] = splitTarget(target);
  const file = relative === undefined ? undefined : path.join(project.displayRoot, relative);
  const found = file === undefined ? undefined : runAtLine(runs, project.root, file, featureTextOf(project, file), line);
  if (file === undefined || found?.execution === undefined) return { unavailable: translate('editor.view.notPlayed.box') };
  return severalActsInstead(found.scenario, translate, project.isFront()) ?? drawBox(project, file, line, found, found.execution, translate);
}

/** A Box shows one act: the acts of several would mix, as in the report. */
export function severalActsInstead(scenario: RunScenario, translate: Translator, front = false): { readonly unavailable: string } | undefined {
  const acts = scenario.playedActs ?? [];
  if (acts.length < 2) return undefined;
  const listed = acts.map((act, index) => `${index + 1}. ${act}`).join('\n');
  return { unavailable: translate(front ? 'editor.view.severalActs.boxOnAFront' : 'editor.view.severalActs.box', { count: acts.length, acts: listed }) };
}

function drawBox(project: EditorProject, file: string, line: number, found: FoundRun, execution: RunExecution, translate: Translator): Exclude<BoxView, { unavailable: string }> {
  const { scenario } = found;
  const startingEvent = startingEventOf(scenario);
  const [first, ...others] = scenario.actions ?? [];
  const name = scenario.scenario ?? '';
  const uncalledStubs = execution.uncalledStubs ?? [];
  return {
    title: name,
    run: {
      ...(execution.status === undefined ? {} : { status: statusBadge(execution.status, translate) }),
      ...(execution.durationMs === undefined ? {} : { duration: durationOf(execution.durationMs) }),
      date: translate('editor.box.lastRun', { date: localDateTime(new Date(found.ranAt).toISOString()) }),
    },
    triggers: startingEvent !== undefined ? [eventTrigger(startingEvent, execution, translate)] : actorTriggers(project, scenario, translate),
    inputs: boxInputs(project, scenario, execution, translate),
    useCase: {
      title: useCaseText(project, first ?? startingEvent ?? name),
      subtitle: name,
      alsoPerforms: others.map((description) => useCaseText(project, description)),
    },
    outputs: boxOutputs(project, scenario, execution, translate),
    ...answeredOutcome(scenario.outcomes ?? [], execution, translate),
    labels: { ...boxLabels(translate), useCase: coreLabel(scenario, translate) },
    sections: {
      requests: { heading: translate('editor.box.requests'), requests: (execution.requests ?? []).map(boxRequest) },
      ...(uncalledStubs.length === 0 ? {} : { uncalledStubs: { heading: translate('editor.box.uncalledStubs'), stubs: uncalledStubs } }),
      steps: { heading: translate('editor.box.steps'), steps: stepsOf(project, file, line, scenario, execution, translate) },
    },
  };
}

/** The status the act got, judged as the report judges it: a failed scenario shows what came back, not what it wanted. */
export function answeredOutcome(expected: readonly string[], run: JudgedRun, translate: Translator): Pick<Exclude<BoxView, { unavailable: string }>, 'outcomes' | 'expectedOutcome'> {
  const response = scenarioResponseOf(expected, run);
  if (response === undefined) return { outcomes: expected };
  const codes = { count: expected.length, codes: expected.join(', ') };
  if (response.received === undefined) return { outcomes: [], expectedOutcome: translate('editor.box.unanswered', codes) };
  if (!response.unexpected) return { outcomes: [response.received] };
  return { outcomes: [response.received], expectedOutcome: translate('editor.box.expectedStatus', codes) };
}

export function coreLabel(scenario: { readonly actions?: readonly unknown[]; readonly events?: readonly unknown[] }, translate: Translator): string {
  return translate(isItsOwnCore(scenario) ? 'box.core.scenario' : 'editor.box.label.useCase');
}

function boxLabels(translate: Translator): Omit<Exclude<BoxView, { unavailable: string }>['labels'], 'useCase'> {
  return {
    box: translate('editor.box.label.box'),
    sequence: translate('editor.box.label.sequence'),
    close: translate('editor.box.label.close'),
    inputs: translate('editor.box.label.inputs'),
    outputs: translate('editor.box.label.outputs'),
    noInput: translate('editor.box.label.noInput'),
    noOutput: translate('editor.box.label.noOutput'),
    noTrigger: translate('editor.box.label.noTrigger'),
    showSteps: translate('editor.box.label.showSteps'),
    payload: translate('editor.box.label.payload'),
    request: translate('editor.box.label.request'),
    response: translate('editor.box.label.response'),
  };
}

function actorTriggers(project: EditorProject, scenario: RunScenario, translate: Translator): BoxPart[] {
  return startingActorsOf(scenario).map((type) => {
    const kind = project.kindOf(type) ?? 'human';
    const className = project.classOfType(type);
    const site = className === undefined ? undefined : project.classSite(className);
    return {
      name: site === undefined ? { text: capitalizeFirst(type) } : { text: capitalizeFirst(type), link: revealLink(site.file, site.line) },
      kind: translate('editor.box.actorKind', { kind: translate(`editor.actorKind.${kind}` as MessageKey) }),
      intention: actorIntention(kind),
      payloads: [],
    };
  });
}

/** A scenario an event drives has no actor: the fact received triggers the reaction. */
function eventTrigger(event: string, execution: RunExecution, translate: Translator): BoxPart {
  return {
    name: { text: event },
    kind: translate('editor.box.event'),
    intention: 'system',
    payloads: (execution.receivedEvents?.find((received) => received.id === event)?.samples ?? []).map(readable),
  };
}

/**
 * The declared dependencies, each carrying what the run read from it or seeded in it — one card per dependency, as in
 * the report; then the seeded states and the reads no declared dependency covers. A stubbed command an output shows
 * is drawn there, its answer coming back from it.
 */
export function boxInputs(project: EditorProject, scenario: RunScenario, execution: RunExecution, translate: Translator): BoxPart[] {
  const read = execution.consumedQueries ?? [];
  const seeded = execution.seededStates ?? [];
  const attached = new Set<MeasuredSystem>();
  const declared = inputsLeftOf(scenario.inputs ?? [], answeredFromOutputsOf(scenario.inputs ?? [], expectedOutputsOf(scenario))).map((input) => {
    const measured = [...read.filter((call) => readsCall(input, call)), ...seeded.filter((state) => belongsTo(state, input.system))];
    measured.forEach((each) => attached.add(each));
    const down = isInputDown(input) ? downOf(scenario, input.system) : undefined;
    const samples = measured.flatMap((each) => each.samples ?? []);
    return down === undefined
      ? systemPart(project, input.system, 'normal', inputLabelOf(input, translate), samples, translate)
      : systemPart(project, input.system, down.state, translate(down.label), samples, translate);
  });
  const loose = [...seeded, ...read]
    .filter((measured) => !attached.has(measured) && measured.kind !== 'command')
    .map((measured) => measuredPart(project, measured, 'normal', translate(seeded.includes(measured) ? 'editor.box.seeded' : 'editor.box.read'), translate));
  const unmocked = (execution.unmockedQueries ?? []).map((call) => systemPart(project, call.operation, 'unchecked', translate('editor.box.unmocked'), call.samples ?? [], translate));
  return [...declared, ...loose, ...unmocked];
}

/**
 * The declared effects and state changes with what the run observed; an expected one it did not produce is said so,
 * as failed when the scenario failed. Then what changed unchecked, and the asserted absences.
 */
export function boxOutputs(project: EditorProject, scenario: RunScenario, execution: RunExecution, translate: Translator): BoxPart[] {
  const observed = outputsMeasured(execution);
  const silent = execution.silentEffects ?? [];
  const answers = answersOf(scenario, [...observed, ...silent], translate);
  const shownOnTheirOutput: MeasuredSystem[] = [];
  const expected = expectedOutputsOf(scenario).map((use) => {
    const measured = observed.filter((each) => produces(each, use));
    const unchecked = measured.length > 0 || downOf(scenario, use.system) !== undefined ? [] : silent.filter((each) => shownOnItsOutput(each, use));
    shownOnTheirOutput.push(...unchecked);
    const produced = measured.length > 0 || silent.some((each) => produces(each, use));
    const answer = answers.get(use);
    return { ...expectedOutputPart(project, scenario, execution, use, { measured, unchecked, produced }, translate), ...(answer === undefined ? {} : { answer }) };
  });
  const unchecked = outputsLeftUnchecked(project, { ...execution, silentEffects: silent.filter((each) => !shownOnTheirOutput.includes(each)) }, translate);
  const absences = (scenario.absences ?? []).map((use: DeclaredUse) => systemPart(project, use.system, 'absence', use.label, [], translate));
  return [...expected, ...unchecked, ...absences, ...downElsewhere(project, scenario, translate)];
}

interface OutputSeen {
  readonly measured: readonly MeasuredSystem[];
  /** The changes no step checked drawn on this output's card, by identity alone (`shownOnItsOutput`). */
  readonly unchecked: readonly MeasuredSystem[];
  readonly produced: boolean;
}

/** An expected output only the changes no step checked show is drawn from them, judged as they are, not a second time beside. */
function expectedOutputPart(project: EditorProject, scenario: RunScenario, execution: RunExecution, use: DeclaredUse, seen: OutputSeen, translate: Translator): BoxPart {
  const { measured, unchecked, produced } = seen;
  const down = downOf(scenario, use.system);
  if (down !== undefined) return systemPart(project, use.system, down.state, translate(down.label), measured.flatMap((each) => each.samples ?? []), translate);
  if (unchecked.length > 0) {
    const checked = reachedItsChecks(execution);
    return systemPart(project, use.system, checked ? 'unchecked' : 'normal', translate(checked ? 'editor.box.notChecked' : 'editor.box.observed'), unchecked.flatMap((each) => each.samples ?? []), translate);
  }
  const state: CardState = produced ? 'normal' : execution.status === 'failed' ? 'failed' : 'notProduced';
  const label = state === 'failed' ? translate('editor.box.expectedNotProduced') : state === 'notProduced' ? translate('editor.box.notProduced') : use.label;
  return systemPart(project, use.system, state, label, measured.flatMap((each) => each.samples ?? []), translate);
}

function expectedOutputsOf(scenario: RunScenario): readonly DeclaredUse[] {
  return [...(scenario.effects ?? []), ...(scenario.stateChanges ?? [])];
}

/** What comes back to the use case, by the output it leaves from: the first that shows its system and key. */
function answersOf(scenario: RunScenario, measured: readonly MeasuredSystem[], translate: Translator): ReadonlyMap<DeclaredUse, BoxAnswer> {
  const inputs = scenario.inputs ?? [];
  const outputs = expectedOutputsOf(scenario);
  const answeredFromOutputs = answeredFromOutputsOf(inputs, outputs);
  const isInput = (system: string) => inputs.some((input) => input.system === system);
  const putDown = (system: string) => downOf(scenario, system) !== undefined && (!isInput(system) || answeredFromOutputs.has(system));
  const returns = returnsOf(outputs, answeredFromOutputs, putDown, (use) => measured.filter((each) => produces(each, use)));
  return new Map(
    returns.flatMap((back) => {
      const output = outputs.find((use) => use.system === back.system && use.key === back.key);
      return output === undefined ? [] : [[output, answerOf(back, translate)] as const];
    }),
  );
}

function answerOf(back: CommandReturn<MeasuredSystem>, translate: Translator): BoxAnswer {
  const label = back.down ? translate('editor.box.return.down') : back.status === undefined ? translate('editor.box.return.answer') : String(back.status);
  return { label, down: back.down, title: translate('editor.box.return.title') };
}

/** What changed with no step checking it: not checked in a scenario that passed, only observed in one that stopped before its checks. */
export function outputsLeftUnchecked(project: EditorProject, execution: Pick<RunExecution, 'status' | 'silentEffects'>, translate: Translator): BoxPart[] {
  return [
    ...unverifiedEffectsOf(execution).map((measured) => measuredPart(project, measured, 'unchecked', translate('editor.box.notChecked'), translate)),
    ...unjudgedEffectsOf(execution).map((measured) => measuredPart(project, measured, 'normal', translate('editor.box.observed'), translate)),
  ];
}

/** What the run measured of the outputs: what changed, and what a state check of the screen read, the output as shown. */
export function outputsMeasured(execution: Pick<RunExecution, 'observedEffects' | 'screenReads'>): readonly MeasuredSystem[] {
  return [...(execution.observedEffects ?? []), ...(execution.screenReads ?? [])];
}

/** A mail box put down is no input, the act only writing to it: its failure gets a tile of its own among the outputs. */
function downElsewhere(project: EditorProject, scenario: RunScenario, translate: Translator): BoxPart[] {
  const shown = new Set([...(scenario.inputs ?? []), ...(scenario.effects ?? []), ...(scenario.stateChanges ?? [])].map((use) => use.system));
  return (scenario.failures ?? []).filter((failure) => !shown.has(failure.system)).flatMap((failure) => {
    const down = downOf(scenario, failure.system);
    return down === undefined ? [] : [systemPart(project, failure.system, down.state, translate(down.label), [], translate)];
  });
}

function measuredPart(project: EditorProject, measured: MeasuredSystem, state: CardState, fallback: string, translate: Translator): BoxPart {
  const change = measured.change === undefined ? undefined : describeChange(measured.change, translate);
  const label = change === undefined ? fallback : state === 'unchecked' ? translate('editor.box.changeNotChecked', { change }) : change;
  return systemPart(project, measured.systemKey ?? measured.system, state, label, measured.samples ?? [], translate);
}

// A model frozen before the report read the runs for its failures took each one for met.
function downOf(scenario: RunScenario, system: string): { readonly state: CardState; readonly label: 'editor.box.down' | 'editor.box.downNeverMet' | 'editor.box.downUnverified' } | undefined {
  const failure = scenario.failures?.find((each) => each.system === system);
  if (failure === undefined) return undefined;
  if (failure.outage === 'missed') return { state: 'failed', label: 'editor.box.downNeverMet' };
  if (failure.outage === 'unverified') return { state: 'failed', label: 'editor.box.downUnverified' };
  return { state: 'failed', label: 'editor.box.down' };
}

function inputLabelOf(input: DeclaredUse, translate: Translator): string | undefined {
  const operations = input.ops?.join(', ');
  return input.unverifiedOrigin === true ? translate('editor.box.calledDuringTheEvent', { operations: operations ?? '' }) : (input.label ?? operations);
}

function systemPart(project: EditorProject, name: string, state: CardState, label: string | undefined, samples: readonly string[], translate: Translator): BoxPart {
  const owner = systemOwner(name, project.systems);
  return {
    name: owner === undefined ? { text: name } : { text: name, link: revealLink(owner.file, owner.line) },
    ...(owner === undefined ? {} : { kind: translateOr(translate, `editor.systemKind.${owner.kind}`, owner.kind), systemKind: owner.kind }),
    ...(label === undefined ? {} : { label }),
    intention: CARD_INTENTIONS[state],
    payloads: samples.map(readable),
  };
}

function belongsTo(measured: MeasuredSystem, system: string): boolean {
  return [measured.systemKey, measured.system].some((name) => name !== undefined && owns(system, name));
}

/** An observed change answers a declared effect: by its operation, its key, or its system. */
function produces(measured: MeasuredSystem, use: DeclaredUse): boolean {
  if (use.op !== undefined) return madeByOperation(measured, use.system, use.op);
  if (use.key !== undefined) return measured.system.includes(use.key) || use.key.startsWith(`${measured.systemKey ?? measured.system}.`);
  return belongsTo(measured, use.system);
}

/** The model's steps, their outcome in the run, each leading to its line in the feature as it is now when the texts still agree. */
function stepsOf(project: EditorProject, file: string, line: number, scenario: RunScenario, execution: RunExecution, translate: Translator): BoxStep[] {
  const played = playedSteps(project, file, line - 1);
  const keywords = writtenKeywordsOf(scenario.gherkin ?? [], scenario.line);
  return (scenario.gherkin ?? []).map((step, index) => {
    const outcome = execution.steps?.[index];
    const now = played[index];
    const agrees = now !== undefined && (now.text === step.text || now.played.some((each) => each.text === step.text));
    const text: ViewText = agrees ? { text: step.text, link: revealLink(file, now.line) } : { text: step.text };
    return {
      keyword: keywords[index] ?? '*',
      text,
      ...(outcome === undefined ? {} : { status: statusBadge(outcome.status, translate) }),
      ...(outcome?.message === undefined ? {} : { message: outcome.message }),
      plain: step.semantic !== true,
    };
  });
}

/** The steps a run line plays — the background's, then its scenario's — in the feature as it is now. */
function playedSteps(project: EditorProject, file: string, runLine: number): ResolvedStep[] {
  const block = readScenarioRunLines(project.textOf(file)).find((run) => run.line === runLine)?.blockLine;
  if (block === undefined) return [];
  return project.stepsOf(file).filter((step) => step.inBackground || step.blockLine === block);
}

function boxRequest(exchange: NonNullable<RunExecution['requests']>[number]): BoxRequest {
  const { status, request, response } = readExchange(exchange);
  return {
    title: `${exchange.method} ${exchange.path}`,
    ...(status === undefined ? {} : { status: { text: status, intention: /^[23]/.test(status) ? 'passed' : 'failed' } }),
    ...(request === undefined ? {} : { request }),
    ...(response === undefined ? {} : { response }),
  };
}

function useCaseText(project: EditorProject, description: string): ViewText {
  const action = project.analysis.actions.find((candidate) => candidate.description === description);
  const site = action === undefined ? undefined : project.useCaseSite(action.name);
  return site === undefined ? { text: description } : { text: description, link: revealLink(site.file, site.line) };
}

function statusBadge(status: string, translate: Translator): ViewBadge {
  const intention: Intention = status === 'passed' ? 'passed' : ['failed', 'undefined', 'ambiguous'].includes(status) ? 'failed' : 'notRun';
  return { text: translateOr(translate, `editor.status.${status}`, status), intention };
}

