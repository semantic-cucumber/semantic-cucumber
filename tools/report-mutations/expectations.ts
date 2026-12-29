import { writtenNameOf, type SemanticOperation } from '../../packages/cucumber/src/vocabulary/steps/convention';
import { isDecidable } from '../../packages/cucumber/src/model/judgements/project/cases/case-applicability';
import type { ReportModel } from '../../packages/cucumber/src/model/judgements/project/model';
import { rightsViewOf } from '../../packages/cucumber/src/report/pages/run-report/back/rights/rights-view';
import type { UndeclaredCall, UndeclaredTable } from '../../packages/cucumber/src/model/facts/run/observed-run';
import type { ScenarioStatus } from '../../packages/cucumber/src/model/facts/run/execution';
import { boxContextOf, runOfScenario, type BoxModel } from '../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/scenario/box/box-reading';
import { scenarioFlowOf, scenarioHeadOf } from '../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/scenario/box/scenario-head';
import { runKeyOf } from '../../packages/cucumber/src/vocabulary/scenario-identity';
import { reportScreensOf } from '../report-views/screens';
import { backHomeCardsOf } from './ways-forward';
import { useCaseSheetOf } from '../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/use-cases/sheet/use-case-sheet';

/** A failure message, or nothing when the report shows what was expected. */
export type Verdict = string | undefined;

/** What a scenario expectation reads: the report, and the name the scenario has in the run that produced it. */
export interface ScenarioInReport {
  readonly model: ReportModel;
  readonly scenario: string;
}

export type CaseState = 'covered' | 'missing' | 'n/a' | 'observed' | 'written';

/** A system named in an expectation covers its facets: `db:customers` covers `db:customers.customers`. */
export function namesSystem(expected: string, actual: string): boolean {
  return actual === expected || actual.startsWith(`${expected}.`) || actual.startsWith(`${expected}:`);
}

/**
 * A name as the report shows it, `inventory:reservations → reserveStock` being `inventory:reservations:reserveStock`,
 * and `db:audit.events / db:audit.events.created` the facet of a table some of whose facets a phrase read.
 */
export function showsSystem(expected: string, shown: string): boolean {
  return shown.split(' / ').some((part) => namesSystem(expected, part) || namesSystem(expected, part.replace(' → ', ':')));
}

/**
 * The holes of a scenario, each by the names the report gives it: `inventory:reservations → reserveStock` is
 * also `inventory:reservations:reserveStock`, the key a step of the analysis names it by.
 */
export function holesOf(subject: ScenarioInReport): string[] {
  return namesOf(runOf(subject).run.silentEffects ?? []);
}

/** What no phrase checked in a scenario an event triggered: another reaction of the event, never a hole. */
export function otherReactionsOf(subject: ScenarioInReport): string[] {
  return namesOf(runOf(subject).run.otherReactions ?? []);
}

/** A scenario an event triggered is judged in restricted mode: its effects are never blamed on it. */
export function triggeredByAnEvent(subject: ScenarioInReport): boolean {
  return (runOf(subject).run.receivedEvents ?? []).length > 0;
}

function namesOf(effects: readonly { readonly system: string; readonly systemKey?: string }[]): string[] {
  return effects.flatMap((effect) => {
    const named = effect.system.replace(' → ', ':');
    return [...new Set([effect.system, named, ...(effect.systemKey === undefined ? [] : [effect.systemKey])])];
  });
}

export function runOf({ model, scenario }: ScenarioInReport) {
  const matching = model.scenarios.filter((entry) => entry.scenario === scenario);
  if (matching.length !== 1) {
    const problem = matching.length === 0 ? 'No scenario' : 'Several scenarios';
    throw new Error(`${problem} named "${scenario}" in the report of ${model.project}.`);
  }
  const entry = matching[0]!;
  const run = model.execution?.byScenario[entry.key];
  if (run === undefined) throw new Error(`The scenario "${scenario}" was not played: the report has no run of it.`);
  return { entry, run };
}

export interface ScenarioNotPassed {
  readonly key: string;
  readonly status: ScenarioStatus;
  readonly brokenStep?: string;
}

export function scenariosNotPassed(model: ReportModel): ScenarioNotPassed[] {
  return Object.entries(model.execution?.byScenario ?? {})
    .filter(([, run]) => run.status !== 'passed')
    .map(([key, run]) => {
      const brokenStep = failureCauseOf(run);
      return { key, status: run.status, ...(brokenStep === undefined ? {} : { brokenStep }) };
    });
}

// A hook that fails leaves its steps skipped: the cause is then the hook's own.
function failureCauseOf(run: ReturnType<typeof runOf>['run']): string | undefined {
  const broken = run.steps?.find((step) => step.status !== 'passed' && step.status !== 'skipped');
  if (broken !== undefined) return broken.message === undefined ? broken.text : `${broken.text} — ${broken.message}`;
  const hooks = run.failedHooks?.map((hook) => `${hook.kind} hook — ${hook.message}`) ?? [];
  return hooks.length === 0 ? undefined : hooks.join('; ');
}

/** A mutant that fails proves nothing about what the report sees: the scenario stopped before its end. */
export function playedThrough(subject: ScenarioInReport, role: string): Verdict {
  const { run } = runOf(subject);
  if (run.status === 'passed') return undefined;
  const failureCause = failureCauseOf(run);
  const cause = failureCause === undefined ? '' : ` It broke on: ${failureCause}`;
  return `The ${role} "${subject.scenario}" did not pass (${run.status}): nothing can be judged on it.${cause}`;
}

/** A mutant meant to fail that passed shows nothing of what a failure leaves behind. */
export function stoppedEarly(subject: ScenarioInReport): Verdict {
  const { run } = runOf(subject);
  return run.status === 'passed' ? `The mutant "${subject.scenario}" passed: it was meant to stop before its end.` : undefined;
}

export function holeShown(subject: ScenarioInReport, system: string): Verdict {
  const holes = holesOf(subject);
  if (holes.some((hole) => namesSystem(system, hole))) return undefined;
  return `No unasserted effect on ${system} in "${subject.scenario}"; the report shows ${listed(holes)}.`;
}

/** What a scenario an event triggered shows as another reaction of the event, never blamed. */
export function otherReactionShown(subject: ScenarioInReport, system: string): Verdict {
  const reactions = otherReactionsOf(subject);
  if (reactions.some((reaction) => namesSystem(system, reaction))) return undefined;
  return `No other reaction on ${system} in "${subject.scenario}"; the report shows ${listed(reactions)}.`;
}

/** A route the act called (`POST /refunds`) or a table it wrote that nothing declares. */
export function undeclaredShown(subject: ScenarioInReport, name: string): Verdict {
  const shown = undeclaredNamesOf(runOf(subject).run);
  if (shown.includes(name)) return undefined;
  return `Nothing undeclared named ${name} in "${subject.scenario}"; the report shows ${listed(shown)}.`;
}

/** Every scenario of the suite with what it touched that nothing declares: none, for a suite that declares it all. */
export function undeclaredEverywhere(model: ReportModel): string[] {
  return model.scenarios.flatMap((entry) => {
    const run = model.execution?.byScenario[entry.key];
    const shown = run === undefined ? [] : undeclaredNamesOf(run);
    return shown.length === 0 ? [] : [`${entry.scenario}: ${shown.join(', ')}`];
  });
}

function undeclaredNamesOf(run: { readonly undeclaredCalls?: readonly UndeclaredCall[]; readonly undeclaredTables?: readonly UndeclaredTable[] }): string[] {
  return [...(run.undeclaredCalls ?? []).map((call) => `${call.method} ${call.path}`), ...(run.undeclaredTables ?? []).map((table) => table.table)];
}

export function noHoleShown(subject: ScenarioInReport, system: string): Verdict {
  const holes = holesOf(subject).filter((hole) => namesSystem(system, hole));
  return holes.length === 0 ? undefined : `"${subject.scenario}" already shows an unasserted effect on ${listed(holes)}.`;
}

/** The way forward « Fill the holes » of the home: its main reason and count, then the others in the order they are said; none, no way forward. */
export function testGapsOffered(model: ReportModel, expected: readonly (readonly [reason: string, count: number])[]): Verdict {
  const offered = testGapsOfferedOn(model);
  if (JSON.stringify(offered) === JSON.stringify(expected)) return undefined;
  return `The home offers to fill ${listed(offered.map((reason) => reason.join(' ')))}, not ${listed(expected.map((reason) => reason.join(' ')))}.`;
}

/** The reasons the way forward « Fill the holes » of the home gives, each with its count, the main one first. */
export function testGapsOfferedOn(model: ReportModel): (readonly [reason: string, count: unknown])[] {
  const card = backHomeCardsOf(model).find(({ kind }) => kind === 'holes');
  return card === undefined ? [] : [[reasonNamedBy(card.unit.key), card.n] as const, ...(card.others ?? []).map(({ key, params }) => [reasonNamedBy(key), params?.['count']] as const)];
}

function reasonNamedBy(key: string): string {
  return key.replace(/^guide\./u, '').replace(/\.unit$/u, '').replace(/^testGap\./u, '');
}

export function unmockedQueryGapShown(subject: ScenarioInReport, operation: string): Verdict {
  const unmocked = unmockedQueryGapsOf(subject);
  if (unmocked.some((name) => namesSystem(operation, name))) return undefined;
  return `No query called without a stub on ${operation} among the test gaps of "${subject.scenario}"; the report shows ${listed(unmocked)}.`;
}

export function noUnmockedQueryGapShown(subject: ScenarioInReport): Verdict {
  const unmocked = unmockedQueryGapsOf(subject);
  return unmocked.length === 0 ? undefined : `"${subject.scenario}" is reproached with calling without a stub ${listed(unmocked)}.`;
}

function unmockedQueryGapsOf(subject: ScenarioInReport): string[] {
  const key = runKeyOf(runOf(subject).entry);
  const problems = (subject.model.incompleteness?.scenarios ?? []).find((scenario) => scenario.key === key)?.problems ?? [];
  return problems.filter((problem) => problem.kind === 'unmockedQuery').map((problem) => problem.detail ?? '');
}

export function uncalledStubShown(subject: ScenarioInReport, stub: string): Verdict {
  const uncalled = runOf(subject).run.uncalledStubs ?? [];
  if (uncalled.some((name) => namesSystem(stub, name))) return undefined;
  return `No uncalled stub ${stub} in "${subject.scenario}"; the report shows ${listed(uncalled)}.`;
}

export function noUncalledStubShown(subject: ScenarioInReport, stub: string): Verdict {
  const uncalled = (runOf(subject).run.uncalledStubs ?? []).filter((name) => namesSystem(stub, name));
  return uncalled.length === 0 ? undefined : `"${subject.scenario}" already shows the uncalled stub ${listed(uncalled)}.`;
}

export function inputShown(subject: ScenarioInReport, system: string): Verdict {
  const inputs = runOf(subject).entry.inputs.flatMap((input) => [input.system, ...input.ops.map((op) => `${input.system}.${op}`)]);
  if (inputs.some((input) => namesSystem(system, input))) return undefined;
  return `${system} is not an input of "${subject.scenario}"; its inputs are ${listed(inputs)}.`;
}

/** An input the Box says called during the event, no Then after the event checking it. */
export function inputOfUnverifiedOriginShown(subject: ScenarioInReport, system: string): Verdict {
  const unverified = runOf(subject).entry.inputs.filter((input) => input.unverifiedOrigin === true).map((input) => input.system);
  if (unverified.some((input) => namesSystem(system, input))) return undefined;
  return `${system} is not an input of unverified origin in "${subject.scenario}"; those are ${listed(unverified)}.`;
}

/** An answer the scenario's act read from a system, as the run kept it: `RESERVED` in the reservation's response. */
export function answerRead(subject: ScenarioInReport, system: string, fragment: string): Verdict {
  const read = (runOf(subject).run.consumedQueries ?? []).filter((consumed) => [consumed.system, consumed.systemKey ?? ''].some((name) => namesSystem(system, name)));
  if (read.some((consumed) => consumed.samples.some((sample) => sample.includes(fragment)))) return undefined;
  return read.length === 0 ? `Nothing read from ${system} in "${subject.scenario}".` : `What "${subject.scenario}" read from ${system} does not say ${fragment}.`;
}

export function effectShown(subject: ScenarioInReport, system: string): Verdict {
  const { entry } = runOf(subject);
  const effects = [...entry.effects, ...(entry.stateChanges ?? [])].flatMap((effect) => [effect.system, ...('key' in effect && effect.key ? [effect.key] : [])]);
  if (effects.some((effect) => namesSystem(system, effect))) return undefined;
  return `${system} is not an effect of "${subject.scenario}"; its effects are ${listed(effects)}.`;
}

interface BoxTileDrawn {
  readonly system: string;
  readonly state: string;
  readonly payloads?: readonly { readonly system?: string }[];
  readonly family?: string;
}

/** A tile the Box of the scenario draws among its outputs, in the state its screen gives it. */
export function outputTileShown(subject: ScenarioInReport, system: string, state: string): Verdict {
  return tileShown(subject, 'outputs', system, state);
}

export function inputTileShown(subject: ScenarioInReport, system: string, state: string): Verdict {
  return tileShown(subject, 'inputs', system, state);
}

/** The calls of the run the Box hangs on the input tile of a system, by the name the run gives each. */
export function inputTileCalls(subject: ScenarioInReport, system: string, calls: readonly string[]): Verdict {
  const tile = tilesDrawn(subject, 'inputs').find((drawn) => showsSystem(system, drawn.system));
  if (tile === undefined) return `The Box of "${subject.scenario}" draws no ${system} among its inputs.`;
  const hung = (tile.payloads ?? []).map((payload) => payload.system ?? '(unnamed)');
  return [...hung].sort().join() === [...calls].sort().join() ? undefined : `The input ${system} of "${subject.scenario}" carries ${listed(hung)}, not ${listed(calls)}.`;
}

/** A tile names the kind of its system after its family: a storage drawn as a partner reads as an external API. */
export function outputTilesFamily(subject: ScenarioInReport, system: string, family: string): Verdict {
  const tiles = tilesDrawn(subject, 'outputs').filter((drawn) => showsSystem(system, drawn.system));
  if (tiles.length === 0) return `The Box of "${subject.scenario}" draws no ${system} among its outputs.`;
  const others = tiles.filter((tile) => tile.family !== family);
  return others.length === 0 ? undefined : `The Box of "${subject.scenario}" draws ${system} as ${listed(others.map((tile) => `${tile.family} (${tile.state})`))}, not as ${family}.`;
}

function tilesDrawn(subject: ScenarioInReport, side: 'inputs' | 'outputs'): readonly BoxTileDrawn[] {
  const scenarios = reportScreensOf(subject.model, new Date(0)).scenarios as Record<string, { readonly box: { readonly stage?: Readonly<Record<'inputs' | 'outputs', readonly BoxTileDrawn[]>> } }>;
  return scenarios[runKeyOf(runOf(subject).entry)]?.box.stage?.[side] ?? [];
}

function tileShown(subject: ScenarioInReport, side: 'inputs' | 'outputs', system: string, state: string): Verdict {
  const tiles = tilesDrawn(subject, side);
  if (tiles.some((tile) => showsSystem(system, tile.system) && tile.state === state)) return undefined;
  return `The Box of "${subject.scenario}" draws among its ${side} no ${system} in the state ${state}; its ${side} are ${listed(tiles.map((tile) => `${tile.system} (${tile.state})`))}.`;
}

interface AnswerOpened {
  readonly http?: { readonly payloads?: readonly { readonly samples?: readonly string[] }[] } | null;
}

/** What a click on the code of the Box opens: the request the act sent and the body it got back. */
export function answerBehindTheCode(subject: ScenarioInReport, fragment: string): Verdict {
  const scenarios = reportScreensOf(subject.model, new Date(0)).scenarios as Record<string, { readonly box: { readonly scene?: AnswerOpened } }>;
  const samples = (scenarios[runKeyOf(runOf(subject).entry)]?.box.scene?.http?.payloads ?? []).flatMap((payload) => payload.samples ?? []);
  if (samples.some((sample) => sample.includes(fragment))) return undefined;
  return samples.length === 0 ? `The code of the Box of "${subject.scenario}" opens nothing.` : `What the code of the Box of "${subject.scenario}" opens does not say ${fragment}: ${listed(samples)}.`;
}

interface UnverifiedSaid {
  readonly title: { readonly params?: Readonly<Record<string, unknown>> };
  readonly groups: readonly unknown[];
}

/** The calls observed and not verified, as the Box of the scenario says them: how many routes its title counts, over how many moments. */
export function unverifiedRoutesInBox(subject: ScenarioInReport, count: number, moments: number): Verdict {
  const scenarios = reportScreensOf(subject.model, new Date(0)).scenarios as Record<string, { readonly box: { readonly scene?: { readonly unverifiedCalls: UnverifiedSaid | null } } }>;
  return unverifiedRoutesDiffer(`The Box of "${subject.scenario}"`, scenarios[runKeyOf(runOf(subject).entry)]?.box.scene?.unverifiedCalls, count, moments);
}

export function unverifiedRoutesOnSheet(model: ReportModel, action: string, count: number, moments: number): Verdict {
  const sheets = (reportScreensOf(model, new Date(0))['use-cases'] as { readonly sheets: Record<string, { readonly unverified?: UnverifiedSaid | null }> }).sheets;
  const sheet = Object.entries(sheets).find(([name]) => name === action || name.startsWith(`${action} · `))?.[1];
  return unverifiedRoutesDiffer(`The sheet of ${action}`, sheet?.unverified, count, moments);
}

function unverifiedRoutesDiffer(where: string, said: UnverifiedSaid | null | undefined, count: number, moments: number): Verdict {
  const shown = said === null || said === undefined ? 'none' : `${String(said.title.params?.['count'])} over ${said.groups.length} moment(s)`;
  const expected = `${count} over ${moments} moment(s)`;
  return shown === expected ? undefined : `${where} counts as routes not verified ${shown}, not ${expected}.`;
}

/** What the head of the scenario's page says it reads, the first number of its "read → written". */
export function readCountSaid(subject: ScenarioInReport, expected: number): Verdict {
  const host = { ...subject.model, project: subject.model.project ?? undefined } as BoxModel;
  const { entry } = runOf(subject);
  const { read } = scenarioFlowOf(entry as never, runOfScenario(entry as never, host) as never, boxContextOf(host, host, true));
  return read === expected ? undefined : `The head of "${subject.scenario}" says it reads ${read}, not ${expected}.`;
}

/** Who starts a scenario: the actors playing its use case, or the event it receives, with what the scenario fixes of its payload. */
export type StarterExpected = { readonly actors: readonly string[] } | { readonly event: string; readonly payload?: Readonly<Record<string, unknown>> };

interface TriggerDrawn {
  readonly actors?: readonly { readonly name: string }[];
  readonly event?: string;
  readonly payloads?: readonly { readonly samples?: readonly string[] }[];
}

/** Who starts the scenario, as the trigger of its Box draws it and as the head of its page says who plays it. */
export function starterShown(subject: ScenarioInReport, expected: StarterExpected): Verdict {
  const host = { ...subject.model, project: subject.model.project ?? undefined } as BoxModel;
  const { entry } = runOf(subject);
  const scenarios = reportScreensOf(subject.model, new Date(0)).scenarios as Record<string, { readonly box: { readonly stage?: { readonly trigger: TriggerDrawn } } }>;
  const trigger = scenarios[runKeyOf(entry)]?.box.stage?.trigger ?? {};
  const head = scenarioHeadOf(entry as never, runOfScenario(entry as never, host) as never, { ...boxContextOf(host, host, true), playedActions: [] });
  const drawn = trigger.event !== undefined ? `the event ${trigger.event}` : `the actors ${listed((trigger.actors ?? []).map((actor) => actor.name))}`;
  const said = `The Box of "${subject.scenario}" is started by ${drawn}, its head says it is played by ${listed(head.actors)}`;
  if ('actors' in expected) {
    const same = (names: readonly string[]) => [...names].sort().join() === [...expected.actors].sort().join();
    return trigger.event === undefined && same((trigger.actors ?? []).map((actor) => actor.name)) && same(head.actors) ? undefined : `${said}, not by ${listed(expected.actors)} alone.`;
  }
  const received = (trigger.payloads ?? []).flatMap((payload) => payload.samples ?? []).map((sample) => JSON.parse(sample) as Record<string, unknown>);
  const carried = Object.entries(expected.payload ?? {}).every(([field, value]) => received.some((sample) => sample[field] === value));
  return trigger.event === expected.event && carried && head.actors.length === 0 ? undefined : `${said}, not by the event ${expected.event} carrying ${JSON.stringify(expected.payload ?? {})} and played by no one.`;
}

/** The scenarios the sheet of a use case of a front lists as playing it. */
export function scenariosPlayingOnSheet(model: ReportModel, action: string, expected: readonly string[]): Verdict {
  const sheets = (reportScreensOf(model, new Date(0))['use-cases'] as { readonly sheets: Record<string, { readonly played?: readonly { readonly scenario: string }[] }> }).sheets;
  const played = (Object.entries(sheets).find(([name]) => name === action || name.startsWith(`${action} · `))?.[1].played ?? []).map((each) => each.scenario);
  return [...played].sort().join('|') === [...expected].sort().join('|') ? undefined : `The sheet of ${action} lists as playing it ${listed(played)}, not ${listed(expected)}.`;
}

interface SheetDependencyDrawn {
  readonly system: string;
  readonly failure: { readonly tone: string };
}

/** The tone the sheet of a use case gives the outage of a dependency: `miss` asks for a test, `muted` asks for none. */
export function dependencyOutageToneShown(model: ReportModel, action: string, system: string, tone: string): Verdict {
  const sheets = (reportScreensOf(model, new Date(0))['use-cases'] as { readonly sheets: Record<string, { readonly dependencies?: { readonly entries: readonly SheetDependencyDrawn[] } }> }).sheets;
  const sheet = Object.entries(sheets).find(([name]) => name === action || name.startsWith(`${action} · `))?.[1];
  const entries = sheet?.dependencies?.entries ?? [];
  if (entries.some((entry) => namesSystem(system, entry.system) && entry.failure.tone === tone)) return undefined;
  return `The sheet of "${action}" draws no dependency ${system} whose outage is ${tone}; it draws ${listed(entries.map((entry) => `${entry.system} (${entry.failure.tone})`))}.`;
}

/** What the sheet of a use case says of its dependencies as a whole: its pill, beside the outages tested out of those owed. */
export function dependenciesSaidOnSheet(model: ReportModel, action: string, pill: 'common.covered' | 'common.partlyTested' | 'common.untested', tested: number, owed: number): Verdict {
  interface Summary { readonly covered: { readonly text: { readonly key: string } }; readonly said: { readonly params: { readonly tested: number; readonly total: number } } }
  const sheets = (reportScreensOf(model, new Date(0))['use-cases'] as { readonly sheets: Record<string, { readonly dependencies?: { readonly summary: Summary | null } | null }> }).sheets;
  const summary = Object.entries(sheets).find(([name]) => name === action || name.startsWith(`${action} · `))?.[1].dependencies?.summary;
  const said = summary ? `${summary.covered.text.key} beside ${summary.said.params.tested} of ${summary.said.params.total}` : 'nothing';
  return said === `${pill} beside ${tested} of ${owed}` ? undefined : `The sheet of "${action}" says of its dependencies ${said}, not ${pill} beside ${tested} of ${owed}.`;
}

/** The effects the sheet of a use case says its scenarios check, each as its system then its label. */
export function effectsOnSheet(model: ReportModel, action: string): string[] {
  return useCaseSheetOf(actionNamed(model, action), model as never).effects.map((effect) => `${effect.system} ${effect.label}`);
}

export function actionShown(model: ReportModel, description: string): Verdict {
  const names = model.actions.map((action) => action.name);
  return names.includes(description) ? undefined : `No action "${description}" in the report; it lists ${listed(names)}.`;
}

export function caseShown(model: ReportModel, action: string, kind: string, state: CaseState): Verdict {
  const found = actionNamed(model, action).cases.find((entry) => entry.kind === kind);
  if (found === undefined) return `The use case "${action}" has no case ${kind}.`;
  // Owed as the score counts it: expected and possible.
  const actual: CaseState = !isDecidable(found) ? unowedStateOf(found) : found.covered ? 'covered' : 'missing';
  return actual === state ? undefined : `The case ${kind} of "${action}" is ${actual}, not ${state}.`;
}

// As the home's grid tells it: a case out of the template stays shown in the state its scenario left it.
function unowedStateOf(found: { readonly covered: boolean; readonly written?: boolean }): CaseState {
  if (found.covered) return 'observed';
  return found.written === true ? 'written' : 'n/a';
}

/** How a dependency serves an action: what it answers is read, what the action sends it is written. */
export type DependencyRole = 'read' | 'written' | 'read-written';

export interface DependencyExpected {
  readonly failureTested?: boolean;
  readonly failureSuggested?: boolean;
  readonly role?: DependencyRole;
}

export function dependencyShown(
  model: ReportModel,
  action: string,
  system: string,
  expected: DependencyExpected = {},
): Verdict {
  const dependencies = actionNamed(model, action).dependencies;
  const found = dependencies.find((dependency) => dependency.system === system);
  if (found === undefined) return `${system} is not a dependency of "${action}"; it has ${listed(dependencies.map((dependency) => dependency.system))}.`;
  if (expected.failureTested !== undefined && found.failureTested !== expected.failureTested) {
    return `The failure of ${system} is ${found.failureTested ? '' : 'not '}tested for "${action}".`;
  }
  const suggested = found.failureSuggested === true;
  if (expected.failureSuggested !== undefined && suggested !== expected.failureSuggested) {
    return `The failure of ${system} is ${suggested ? '' : 'not '}suggested for "${action}".`;
  }
  const role = (found as { readonly role?: DependencyRole }).role;
  if (expected.role !== undefined && role !== expected.role) return `${system} is ${role ?? 'unqualified'} for "${action}", not ${expected.role}.`;
  return undefined;
}

export function noDependencyShown(model: ReportModel, action: string, system: string): Verdict {
  const found = actionNamed(model, action).dependencies.some((dependency) => dependency.system === system);
  return found ? `${system} is still a dependency of "${action}".` : undefined;
}

/** A figure of the mutated run against the same figure of the run as written. */
export function changeShown(before: unknown, after: unknown, expected: number): Verdict {
  if (typeof before !== 'number' || typeof after !== 'number') return `The figure read is not a number (before: ${String(before)}, after: ${String(after)}).`;
  const change = after - before;
  return change === expected ? undefined : `The figure moved by ${change} (${before} → ${after}), not by ${expected}.`;
}

function actionNamed(model: ReportModel, name: string) {
  const action = model.actions.find((entry) => entry.name === name);
  if (action === undefined) throw new Error(`No action "${name}" in the report; it lists ${listed(model.actions.map((entry) => entry.name))}.`);
  return action;
}

function listed(values: readonly string[]): string {
  return values.length === 0 ? 'none' : values.join(', ');
}

/** A step's system and a hole's are the same thing seen at two grains: `db:customers.customers.created` and `db:customers.customers`. */
function sameSystem(first: string, second: string): boolean {
  const covers = (whole: string, part: string) => part === whole || part.startsWith(`${whole}.`) || part.startsWith(`${whole}:`);
  return covers(first, second) || covers(second, first);
}

/** The holes the mutant shows and its control does not, one of them on the step's system: what removing it caused. */
export function newHoleShownFor(mutant: ScenarioInReport, control: ScenarioInReport, stepSystem: string): Verdict {
  const before = new Set(holesOf(control));
  const caused = holesOf(mutant).filter((hole) => !before.has(hole));
  if (caused.some((hole) => sameSystem(stepSystem, hole))) return undefined;
  return `No new unasserted effect on ${stepSystem} in "${mutant.scenario}"; it shows ${listed(caused)} beyond its control.`;
}

export function newOtherReactionShownFor(mutant: ScenarioInReport, control: ScenarioInReport, stepSystem: string): Verdict {
  const before = new Set(otherReactionsOf(control));
  const caused = otherReactionsOf(mutant).filter((reaction) => !before.has(reaction));
  if (caused.some((reaction) => sameSystem(stepSystem, reaction))) return undefined;
  return `No new other reaction on ${stepSystem} in "${mutant.scenario}"; it shows ${listed(caused)} beyond its control.`;
}

export function uncalledStubShownFor(subject: ScenarioInReport, stepSystem: string): Verdict {
  const uncalled = runOf(subject).run.uncalledStubs ?? [];
  if (uncalled.some((name) => sameSystem(stepSystem, name))) return undefined;
  return `No uncalled stub ${stepSystem} in "${subject.scenario}"; the report shows ${listed(uncalled)}.`;
}

export function noUncalledStubShownFor(subject: ScenarioInReport, stepSystem: string): Verdict {
  const uncalled = (runOf(subject).run.uncalledStubs ?? []).filter((name) => sameSystem(stepSystem, name));
  return uncalled.length === 0 ? undefined : `"${subject.scenario}" already shows the uncalled stub ${listed(uncalled)}.`;
}

/** The cases a scenario covers that its mutant no longer does: what removing a status leaves behind. */
export function caseLost(mutant: ScenarioInReport, control: ScenarioInReport): Verdict {
  const covered = (runOf(control).entry.cases ?? []).filter((kind) => kind !== 'undetermined');
  if (covered.length === 0) return `The status of "${control.scenario}" lands in no case (undetermined): removing it cannot uncover one.`;
  const still = new Set(runOf(mutant).entry.cases ?? []);
  if (covered.some((kind) => !still.has(kind))) return undefined;
  return `"${mutant.scenario}" still covers what its control covers (${listed(covered)}).`;
}

/** The step a typed mutation named is the primitive it said: a mutation of the wrong step proves nothing. */
export function stepKindShown(subject: ScenarioInReport, text: string, operation: string, role: string): Verdict {
  const step = runOf(subject).entry.gherkin.find((candidate) => candidate.text === text);
  if (step === undefined) return `"${subject.scenario}" has no step "${text}".`;
  if (step.operation === operation && step.role === role) return undefined;
  return `The step "${text}" is ${kindOf(step.role, step.operation)}, not ${kindOf(role, operation)}.`;
}

const KEYWORD_OF_ROLE: Readonly<Record<string, string>> = { context: 'Given', action: 'When', outcome: 'Then' };

function kindOf(role: string | undefined, operation: string | undefined): string {
  if (operation === undefined) return 'a step without primitive';
  return `a ${KEYWORD_OF_ROLE[role ?? ''] ?? role}.${writtenNameOf(operation as SemanticOperation)}`;
}

export type Grant = 'allowed' | 'refused' | 'possibleLeak' | 'inconclusive' | 'unproven' | 'unknown';

/** Why a refusal refused: `auth` for a 401, `role` or `scope` when the context names it, `null` otherwise. */
export type RefusalReason = 'auth' | 'role' | 'scope' | null;

/** What a right no run proved expects, and why it is not proven. */
export interface UnprovenRight {
  readonly expected: Exclude<Grant, 'unproven' | 'unknown'>;
  readonly because: 'failed' | 'outageNeverMet' | 'notPlayedThrough' | 'notPlayed';
}

/** A refusal the cell of the rights matrix names beside the right it says allowed. */
export function refusalNamedBesideRight(model: ReportModel, action: string, actor: string, code: string): Verdict {
  const rows = rightsViewOf(model).grids.flatMap((grid) => grid.domains.flatMap((domain) => domain.rows));
  const cell = rows.find((row) => row.action === action)?.cells.find((each) => each.actor === actor);
  const codes = (cell?.refusals ?? []).map((refusal) => refusal.code);
  if (codes.includes(code)) return undefined;
  return `The cell of ${actor} on "${action}" names no refusal ${code}; it names ${listed(codes)}.`;
}

/** The right the matrix shows for an actor on an action, and its reason when given; an actor no scenario plays there is unknown. */
export function rightShown(model: ReportModel, action: string, actor: string, grant: Grant, reason?: RefusalReason, unproven?: UnprovenRight): Verdict {
  const right = actionNamed(model, action).rights.find((entry) => entry.actor === actor);
  const actual = right === undefined ? 'unknown' : right.grant;
  if (actual !== grant) return `The right of ${actor} on "${action}" is ${actual}, not ${grant}.`;
  if (unproven !== undefined && (right?.expected?.grant !== unproven.expected || right.unproven !== unproven.because)) {
    return `The right of ${actor} on "${action}" expects ${right?.expected?.grant ?? 'nothing'} because ${right?.unproven ?? 'nothing'}, not ${unproven.expected} because ${unproven.because}.`;
  }
  if (reason === undefined || right?.reason === reason) return undefined;
  return `The right of ${actor} on "${action}" is ${grant} for the reason ${right?.reason ?? 'none'}, not ${reason ?? 'none'}.`;
}

/** Where a context stands against the declared scope, as the Context section of an action reads it. */
export type ScopePlace = 'in scope' | 'out of scope';

/** What one line of the Context section shows: an answer, and how the report reads it. */
export interface ContextLine {
  readonly scope: ScopePlace;
  readonly code: string;
  readonly grant: 'allowed' | 'refused' | 'possibleLeak' | 'neutralised' | 'unmeasured' | 'inconclusive' | 'unproven';
}

const RELATION_OF: Readonly<Record<ScopePlace, string>> = { 'in scope': 'inScope', 'out of scope': 'outOfScope' };

/** A line of the Context section of an action: in or out of scope, the code answered there and how it reads. */
export function contextShown(model: ReportModel, action: string, expected: ContextLine): Verdict {
  const contexts = actionNamed(model, action).contexts;
  const lines = contexts.flatMap((context) =>
    context.outcomes.map((outcome) => ({ relation: context.scopeRelation, code: outcome.code, grant: outcome.grant })),
  );
  const found = lines.some(
    (line) => line.relation === RELATION_OF[expected.scope] && line.code === expected.code && line.grant === expected.grant,
  );
  if (found) return undefined;
  const shown = lines.map((line) => `${line.relation ?? 'unjudged'} → ${line.code} ${line.grant}`);
  return `No context "${expected.scope} → ${expected.code} ${expected.grant}" for "${action}"; it shows ${listed(shown)}.`;
}

/** A case of the message entry of a use case, as its page counts it: covered, expected and missing, or not expected. */
export function eventCaseShown(model: ReportModel, useCase: string, kind: string, state: CaseState): Verdict {
  const found = model.actions.find((entry) => entry.name === useCase);
  if (found?.eventCases === undefined) {
    return `No use case ${useCase} triggered by a message in the report; it lists ${listed(model.actions.filter((entry) => entry.eventCases !== undefined).map((entry) => entry.name))}.`;
  }
  const actual = listedCaseStateOf(found.eventCases.find((entry) => entry.kind === kind));
  return actual === state ? undefined : `The event case ${kind} of the use case ${useCase} is ${actual}, not ${state}.`;
}

/** A case of the screen entry of a use case, counted as those of a message entry are. */
export function screenCaseShown(model: ReportModel, useCase: string, kind: string, state: CaseState): Verdict {
  const found = model.actions.find((entry) => entry.name === useCase);
  if (found?.uiCases === undefined) {
    return `No use case ${useCase} of the screen in the report; it lists ${listed(model.actions.filter((entry) => entry.uiCases !== undefined).map((entry) => entry.name))}.`;
  }
  const actual = listedCaseStateOf(found.uiCases.find((entry) => entry.kind === kind));
  return actual === state ? undefined : `The screen case ${kind} of the use case ${useCase} is ${actual}, not ${state}.`;
}

function listedCaseStateOf(listed: { readonly expected: boolean; readonly covered: boolean } | undefined): CaseState {
  if (listed === undefined || (!listed.expected && !listed.covered)) return 'n/a';
  if (!listed.expected) return 'observed';
  return listed.covered ? 'covered' : 'missing';
}

/** A question of the synthesis, matched on the fields given: `{ action, kind: 'dependency', system }`. */
export function questionAsked(model: ReportModel, expected: Readonly<Record<string, string>>): Verdict {
  const questions = model.synthesis.questions as unknown as readonly Readonly<Record<string, unknown>>[];
  if (questions.some((question) => Object.entries(expected).every(([field, value]) => question[field] === value))) return undefined;
  return `No question ${JSON.stringify(expected)} in the synthesis; it asks ${listed(questions.map(questionLabel))}.`;
}

function questionLabel(question: Readonly<Record<string, unknown>>): string {
  return `${String(question.action)} · ${String(question.kind)} ${String(question.system ?? question.caseKind ?? question.signal ?? '')}`.trim();
}
