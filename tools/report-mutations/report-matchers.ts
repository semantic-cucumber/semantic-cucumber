import { expect } from 'vitest';

import {
  answerRead,
  actionShown,
  caseShown,
  contextShown,
  dependencyOutageToneShown,
  dependencyShown,
  effectShown,
  eventCaseShown,
  screenCaseShown,
  holeShown,
  otherReactionShown,
  inputTileCalls,
  inputTileShown,
  outputTilesFamily,
  outputTileShown,
  inputOfUnverifiedOriginShown,
  inputShown,
  noHoleShown,
  noUncalledStubShown,
  playedThrough,
  questionAsked,
  stoppedEarly,
  refusalNamedBesideRight,
  readCountSaid,
  answerBehindTheCode,
  rightShown,
  uncalledStubShown,
  noUnmockedQueryGapShown,
  testGapsOffered,
  unverifiedRoutesInBox,
  dependenciesSaidOnSheet,
  scenariosPlayingOnSheet,
  starterShown,
  unverifiedRoutesOnSheet,
  type StarterExpected,
  unmockedQueryGapShown,
  type CaseState,
  type DependencyExpected,
  type ContextLine,
  type UnprovenRight,
  type Grant,
  type RefusalReason,
  type ScenarioInReport,
  type Verdict,
} from './expectations';
import { caseEverywhere, holeEverywhere, scoreEverywhere, uncalledStubEverywhere, unmockedQueryEverywhere, noUnmockedQueryEverywhere, type Everywhere, type ScenarioEverywhere } from './everywhere';
import type { ScoreSaid } from './printed-outputs';
import { MutationHandle, ScenarioHandle, type MutantInRun, type Shown } from './report-suite';
import { arrowsShown, noArrowShown, participantsShown, type ArrowShown, type ParticipantShown } from './sequence-expectations';
import { deducedChecks } from './step-kinds';

interface ReportMatchers<Result = unknown> {
  /** The scenario, or a mutant and its control, played to its end: what a behaviour of the demo is proven by. */
  toPass(): Result;
  /** A mutant shows the hole and its control does not; a scenario as written shows it. */
  toShowHole(system: string): Result;
  /** In a scenario an event triggered: what no phrase checked, shown as another reaction of the event. */
  toShowOtherReaction(system: string): Result;
  /** A mutant shows the stub uncalled and its control does not; a scenario as written shows it. */
  toShowUncalledStub(stub: string): Result;
  /** A test gap: its act called this query and no stub answered, said on every output when read `.everywhere()`. */
  toLeaveAQueryUnmocked(operation: string): Result;
  /** Read `.everywhere()`: no output reproaches it with a query called without a stub. */
  toBeReproachedWithNoUnmockedQuery(): Result;
  /** The title of the calls observed and not verified, in the Box of the scenario: distinct routes, over how many moments. */
  toCountUnverifiedRoutes(count: number, moments: number): Result;
  toCountUnverifiedRoutesOnTheSheetOf(action: string, count: number, moments: number): Result;
  /** The home's « Fill the holes »: its main reason then the others, `['holes', 2], ['uncalledMock', 1]`; empty, it offers nothing. */
  toOfferToFillTheHoles(expected: readonly (readonly [reason: string, count: number])[]): Result;
  toHaveInput(system: string): Result;
  /** In a scenario an event triggered: an input the reaction called that no Then after the event checks. */
  toShowInputOfUnverifiedOrigin(system: string): Result;
  /** The run kept what the act read from the system, an answer saying `fragment`. */
  toHaveReadAnswer(system: string, fragment: string): Result;
  toHaveEffect(system: string): Result;
  /** The head of the scenario's page announces this many things read. */
  toSayItReads(count: number): Result;
  /** A click on the code of the Box opens the answer the act got, which says this. */
  toOpenBehindItsCode(fragment: string): Result;
  /** The Box draws this starter and the head names the same players: the actors playing the use case, or the event received. */
  toBeStartedBy(expected: StarterExpected): Result;
  /** The sheet of the use case lists these scenarios as playing it. */
  toListAsPlayingOnSheet(action: string, scenarios: readonly string[]): Result;
  /** The sheet of the use case says this of its dependencies: the pill, and the outages tested out of those owed. */
  toSayOfDependenciesOnSheet(action: string, pill: 'common.covered' | 'common.partlyTested' | 'common.untested', tested: number, owed: number): Result;
  /** The Box of the scenario draws the system among its outputs, its tile in this state: `'unasserted'`, `'plain'`. */
  toShowOutputTile(system: string, state: string): Result;
  toShowInputTile(system: string, state: string): Result;
  toHangOnInputTile(system: string, calls: readonly string[]): Result;
  /** Every output tile of the system is drawn in this family: `'storage'`, `'partner'`. */
  toDrawOutputsOfFamily(system: string, family: string): Result;
  /** What the kind of each step a mutant named implies: `without.Then.SideEffect` a hole, and so on. */
  toShowWhatItsKindImplies(): Result;
  toListAction(description: string): Result;
  toHaveCase(action: string, kind: string, state: CaseState): Result;
  /** The score, on the page and at the end of the run: `expect(suite.everywhere).toShowScore({ coveredCases: 14 })`. */
  toShowScore(expected: Partial<ScoreSaid>): Result;
  toHaveDependency(action: string, system: string, expected?: DependencyExpected): Result;
  /** The sheet of the use case draws the outage of the dependency in this tone: `'miss'` asks for a test, `'muted'` for none. */
  toDrawDependencyOutage(action: string, system: string, tone: string): Result;
  toHaveRight(action: string, actor: string, grant: Grant, reason?: RefusalReason, unproven?: UnprovenRight): Result;
  toNameRefusalBesideRight(action: string, actor: string, code: string): Result;
  /**
   * These arrows of the scenario's sequence diagram, in this order, others between; `{ only: true }` the
   * whole diagram; `.not`: none of them. Read on a traced scenario.
   */
  toShowMessages(arrows: readonly ArrowShown[], options?: { readonly only?: boolean }): Result;
  toShowParticipants(participants: readonly ParticipantShown[]): Result;
  /** A line of the Context section of an action: `{ scope: 'out of scope', code: '404', grant: 'refused' }`. */
  toHaveContext(action: string, line: ContextLine): Result;
  /** A case of the message entry of a use case: `toHaveEventCase('Mail the order confirmation', 'inputDown', 'missing')`. */
  toHaveEventCase(useCase: string, kind: string, state: CaseState): Result;
  /** A case of the screen entry of a use case: `toHaveScreenCase('Cancel an order', 'businessRefusal', 'observed')`. */
  toHaveScreenCase(useCase: string, kind: string, state: CaseState): Result;
  /** A question of the synthesis, matched on the fields given: `{ action, kind: 'dependency', system }`. */
  toAsk(question: Readonly<Record<string, string>>): Result;
}

declare module 'vitest' {
  // Declaration merging with Vitest's own interfaces: the type parameter must keep its name.
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unused-vars
  interface Assertion<T = any> extends ReportMatchers<T> {}
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface AsymmetricMatchersContaining extends ReportMatchers {}
}

type SubjectJudge = (subject: ScenarioInReport) => Verdict;

function isEverywhere(subject: ScenarioInReport): subject is ScenarioEverywhere {
  return 'printed' in subject;
}

function isEverywhereReport(received: unknown): received is Everywhere {
  return typeof received === 'object' && received !== null && 'printed' in received && 'report' in received;
}
type PairJudge = (pair: MutantInRun) => Verdict;

/** Nothing could be judged: the subject did not play as it should. Negated or not, an expectation fails on it. */
interface Unjudged {
  readonly unjudged: string;
}

type Judgment = Verdict | Unjudged;

const unjudged = (verdict: Verdict): Unjudged | undefined => (verdict === undefined ? undefined : { unjudged: verdict });
const isUnjudged = (judgment: Judgment): judgment is Unjudged => typeof judgment === 'object';
const textOf = (judgment: Judgment): Verdict => (isUnjudged(judgment) ? judgment.unjudged : judgment);

/** A scenario judged on its own, a mutant against its control: one judgment per run, all of them required. */
function onSubject(received: unknown, onScenario: SubjectJudge, onMutant: PairJudge): Judgment {
  if (received instanceof ScenarioHandle) return everyRun(received.inRuns(), (subject) => unjudged(playedThrough(subject, 'scenario')) ?? onScenario(subject));
  if (received instanceof MutationHandle) {
    const mutantPlayed = (pair: MutantInRun) => (received.meantToFail ? stoppedEarly(pair.mutant) : playedThrough(pair.mutant, 'mutant'));
    return everyRun(received.inRuns(), (pair) => unjudged(mutantPlayed(pair) ?? playedThrough(pair.control, 'control')) ?? onMutant(pair));
  }
  throw new TypeError('Expected a scenario or a mutant of a report suite (suite.scenario(…), suite.mutate(…)).');
}

function everyRun<Subject>(runs: readonly Subject[], judge: (subject: Subject) => Judgment): Judgment {
  if (runs.length === 0) return { unjudged: 'Nothing was played for it.' };
  const failed = runs.map((subject, index) => ({ run: index + 1, judgment: judge(subject) })).filter((outcome) => outcome.judgment !== undefined);
  const first = failed[0];
  if (first === undefined) return undefined;
  if (runs.length === 1) return first.judgment;
  const said = `${textOf(first.judgment)} — in ${failed.length} run(s) out of ${runs.length} (run ${failed.map((outcome) => outcome.run).join(', ')}).`;
  return failed.some((outcome) => isUnjudged(outcome.judgment)) ? { unjudged: said } : said;
}

function onReport(received: unknown, judge: (report: Shown) => Verdict): Verdict {
  if (typeof received !== 'object' || received === null || !('actions' in received)) {
    throw new TypeError('Expected the report of a suite (suite.report).');
  }
  return judge(received as Shown);
}

function result(judgment: Judgment, what: string) {
  const verdict = textOf(judgment);
  return {
    pass: verdict === undefined,
    message: () => (verdict === undefined ? `Expected the report not to show ${what}, and it does.` : verdict),
    ...(isUnjudged(judgment) ? { unjudged: true as const } : {}),
  };
}

type MatcherResult = ReturnType<typeof result>;

/** Negated, an expectation on a subject that played nothing judgeable fails too, instead of passing for its absence. */
function failingWhenUnjudged<Matcher extends (this: { readonly isNot: boolean }, ...args: never[]) => MatcherResult>(matchers: Readonly<Record<string, Matcher>>): Record<string, Matcher> {
  return Object.fromEntries(
    Object.entries(matchers).map(([name, matcher]) => [
      name,
      function (this: { readonly isNot: boolean }, ...args: Parameters<Matcher>) {
        const outcome = matcher.apply(this, args);
        return outcome.unjudged === true && this.isNot ? { ...outcome, pass: true } : outcome;
      } as Matcher,
    ]),
  );
}

expect.extend(failingWhenUnjudged({
  toPass(received: unknown) {
    return result(textOf(onSubject(received, () => undefined, () => undefined)), 'it passed');
  },

  toShowHole(received: unknown, system: string) {
    const verdict = onSubject(
      received,
      (subject) => (isEverywhere(subject) ? holeEverywhere(subject, system) : holeShown(subject, system)),
      ({ mutant, control }) => holeShown(mutant, system) ?? noHoleShown(control, system),
    );
    return result(verdict, `an unasserted effect on ${system}`);
  },

  toShowOtherReaction(received: unknown, system: string) {
    return result(onSubject(received, (subject) => otherReactionShown(subject, system), ({ mutant }) => otherReactionShown(mutant, system)), `another reaction on ${system}`);
  },

  toLeaveAQueryUnmocked(received: unknown, operation: string) {
    const shown = (subject: ScenarioInReport) => (isEverywhere(subject) ? unmockedQueryEverywhere(subject, operation) : unmockedQueryGapShown(subject, operation));
    return result(onSubject(received, shown, ({ mutant }) => shown(mutant)), `the query ${operation} called without a stub, a test gap`);
  },

  toBeReproachedWithNoUnmockedQuery(received: unknown) {
    const shown = (subject: ScenarioInReport) => (isEverywhere(subject) ? noUnmockedQueryEverywhere(subject) : noUnmockedQueryGapShown(subject));
    return result(onSubject(received, shown, ({ mutant }) => shown(mutant)), 'no query called without a stub reproached');
  },

  toShowUncalledStub(received: unknown, stub: string) {
    const shown = (subject: ScenarioInReport) => (isEverywhere(subject) ? uncalledStubEverywhere(subject, stub) : uncalledStubShown(subject, stub));
    // A mutant meant to fail is judged on what its failure leaves: its control is the scenario as written, hole and all.
    const meantToFail = received instanceof MutationHandle && received.meantToFail;
    const verdict = onSubject(received, shown, ({ mutant, control }) => (meantToFail ? shown(mutant) : (uncalledStubShown(mutant, stub) ?? noUncalledStubShown(control, stub))));
    return result(verdict, `the stub ${stub} uncalled`);
  },

  toHaveReadAnswer(received: unknown, system: string, fragment: string) {
    const read = (subject: ScenarioInReport) => answerRead(subject, system, fragment);
    return result(onSubject(received, read, ({ mutant }) => read(mutant)), `${fragment} read from ${system}`);
  },
  toHaveInput(received: unknown, system: string) {
    return result(onSubject(received, (subject) => inputShown(subject, system), ({ mutant }) => inputShown(mutant, system)), `${system} as an input`);
  },

  toShowInputOfUnverifiedOrigin(received: unknown, system: string) {
    return result(onSubject(received, (subject) => inputOfUnverifiedOriginShown(subject, system), ({ mutant }) => inputOfUnverifiedOriginShown(mutant, system)), `${system} as an input of unverified origin`);
  },

  toShowOutputTile(received: unknown, system: string, state: string) {
    return result(onSubject(received, (subject) => outputTileShown(subject, system, state), ({ mutant }) => outputTileShown(mutant, system, state)), `the output ${system} drawn ${state}`);
  },
  toShowInputTile(received: unknown, system: string, state: string) {
    return result(onSubject(received, (subject) => inputTileShown(subject, system, state), ({ mutant }) => inputTileShown(mutant, system, state)), `the input ${system} drawn ${state}`);
  },
  toDrawOutputsOfFamily(received: unknown, system: string, family: string) {
    return result(onSubject(received, (subject) => outputTilesFamily(subject, system, family), ({ mutant }) => outputTilesFamily(mutant, system, family)), `the outputs of ${system} drawn as ${family}`);
  },

  toHangOnInputTile(received: unknown, system: string, calls: readonly string[]) {
    return result(onSubject(received, (subject) => inputTileCalls(subject, system, calls), ({ mutant }) => inputTileCalls(mutant, system, calls)), `the input ${system} carrying ${calls.join(', ')}`);
  },

  toBeStartedBy(received: unknown, expected: StarterExpected) {
    return result(onSubject(received, (subject) => starterShown(subject, expected), ({ mutant }) => starterShown(mutant, expected)), `started by ${JSON.stringify(expected)}`);
  },

  toSayOfDependenciesOnSheet(received: unknown, action: string, pill: 'common.covered' | 'common.partlyTested' | 'common.untested', tested: number, owed: number) {
    return result(onReport(received, (report) => dependenciesSaidOnSheet(report, action, pill, tested, owed)), `${pill} beside ${tested} of ${owed} on the sheet of ${action}`);
  },

  toListAsPlayingOnSheet(received: unknown, action: string, scenarios: readonly string[]) {
    return result(onReport(received, (report) => scenariosPlayingOnSheet(report, action, scenarios)), `${scenarios.join(', ')} playing ${action} on its sheet`);
  },

  toOpenBehindItsCode(received: unknown, fragment: string) {
    return result(onSubject(received, (subject) => answerBehindTheCode(subject, fragment), ({ mutant }) => answerBehindTheCode(mutant, fragment)), `the answer ${fragment} behind the code`);
  },

  toSayItReads(received: unknown, count: number) {
    return result(onSubject(received, (subject) => readCountSaid(subject, count), ({ mutant }) => readCountSaid(mutant, count)), `${count} read in the head`);
  },

  toHaveEffect(received: unknown, system: string) {
    return result(onSubject(received, (subject) => effectShown(subject, system), ({ mutant }) => effectShown(mutant, system)), `${system} as an effect`);
  },

  toShowWhatItsKindImplies(received: unknown) {
    if (!(received instanceof MutationHandle)) throw new TypeError('Expected a mutant of a report suite (suite.mutate(…)).');
    if (received.typed.length === 0) return result('This mutant names no kind of step: write `without.Then.SideEffect(…)` or the like.', 'it');
    const checks = received.typed.flatMap(deducedChecks);
    const verdict = onSubject(
      received,
      () => undefined,
      ({ mutant, control }) => checks.reduce<Verdict>((found, check) => found ?? check.judge(mutant, control), undefined),
    );
    return result(verdict, checks.map((check) => check.label).join(', '));
  },

  toListAction(received: unknown, description: string) {
    return result(onReport(received, (report) => actionShown(report, description)), `the action "${description}"`);
  },

  toHaveCase(received: unknown, action: string, kind: string, state: CaseState) {
    const verdict = isEverywhereReport(received) ? caseEverywhere(received, action, kind, state) : onReport(received, (report) => caseShown(report, action, kind, state));
    return result(verdict, `the case ${kind} of "${action}" ${state}`);
  },

  toShowScore(received: unknown, expected: Partial<ScoreSaid>) {
    if (!isEverywhereReport(received)) throw new TypeError('Expected a suite read everywhere (suite.everywhere).');
    return result(scoreEverywhere(received, expected), `the score ${JSON.stringify(expected)}`);
  },

  toHaveDependency(received: unknown, action: string, system: string, expected: DependencyExpected = {}) {
    return result(onReport(received, (report) => dependencyShown(report, action, system, expected)), `${system} as a dependency of "${action}"`);
  },

  toCountUnverifiedRoutes(received: unknown, count: number, moments: number) {
    const shown = (subject: ScenarioInReport) => unverifiedRoutesInBox(subject, count, moments);
    return result(onSubject(received, shown, ({ mutant }) => shown(mutant)), `${count} routes not verified`);
  },

  toCountUnverifiedRoutesOnTheSheetOf(received: unknown, action: string, count: number, moments: number) {
    return result(onReport(received, (report) => unverifiedRoutesOnSheet(report, action, count, moments)), `${count} routes not verified on the sheet of ${action}`);
  },

  toOfferToFillTheHoles(received: unknown, expected: readonly (readonly [string, number])[]) {
    return result(onReport(received, (report) => testGapsOffered(report, expected)), `the holes to fill ${JSON.stringify(expected)}`);
  },

  toDrawDependencyOutage(received: unknown, action: string, system: string, tone: string) {
    return result(onReport(received, (report) => dependencyOutageToneShown(report, action, system, tone)), `the outage of ${system} drawn ${tone} on the sheet of ${action}`);
  },

  toHaveRight(received: unknown, action: string, actor: string, grant: Grant, reason?: RefusalReason, unproven?: UnprovenRight) {
    return result(onReport(received, (report) => rightShown(report, action, actor, grant, reason, unproven)), `the right of ${actor} on "${action}" ${grant}`);
  },

  toNameRefusalBesideRight(received: unknown, action: string, actor: string, code: string) {
    return result(onReport(received, (report) => refusalNamedBesideRight(report, action, actor, code)), `the refusal ${code} of ${actor} beside its right on "${action}"`);
  },

  toShowMessages(this: { isNot: boolean }, received: unknown, arrows: readonly ArrowShown[], options: { readonly only?: boolean } = {}) {
    if (this.isNot) {
      // Negated, the arrows are refused one by one: none of them may be drawn.
      const verdict = onSubject(received, (subject) => noArrowShown(subject, arrows), ({ mutant }) => noArrowShown(mutant, arrows));
      return { pass: verdict !== undefined, message: () => textOf(verdict) ?? 'The diagram draws none of these arrows.' };
    }
    const verdict = onSubject(received, (subject) => arrowsShown(subject, arrows, options.only), ({ mutant }) => arrowsShown(mutant, arrows, options.only));
    return result(verdict, 'these arrows');
  },

  toShowParticipants(received: unknown, participants: readonly ParticipantShown[]) {
    return result(onSubject(received, (subject) => participantsShown(subject, participants), ({ mutant }) => participantsShown(mutant, participants)), 'these participants');
  },

  toHaveContext(received: unknown, action: string, line: ContextLine) {
    return result(onReport(received, (report) => contextShown(report, action, line)), `the context "${line.scope} → ${line.code} ${line.grant}" of "${action}"`);
  },

  toHaveEventCase(received: unknown, useCase: string, kind: string, state: CaseState) {
    return result(onReport(received, (report) => eventCaseShown(report, useCase, kind, state)), `the event case ${kind} of the use case ${useCase} ${state}`);
  },

  toHaveScreenCase(received: unknown, useCase: string, kind: string, state: CaseState) {
    return result(onReport(received, (report) => screenCaseShown(report, useCase, kind, state)), `the screen case ${kind} of the use case ${useCase} ${state}`);
  },

  toAsk(received: unknown, question: Readonly<Record<string, string>>) {
    return result(onReport(received, (report) => questionAsked(report, question)), `the question ${JSON.stringify(question)}`);
  },
}));
