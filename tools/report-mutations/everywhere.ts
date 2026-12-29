import type { ReportModel } from '../../packages/cucumber/src/model/judgements/project/model';
import { caseShown, holeShown, showsSystem, uncalledStubShown, noUnmockedQueryGapShown, unmockedQueryGapShown, type CaseState, type ScenarioInReport, type Verdict } from './expectations';
import {
  checkReadTheRun,
  missingCasesInRunConsole,
  scoreInRunConsole,
  uncalledStubsInCheck,
  uncalledStubsInRunConsole,
  unmockedQueriesInCheck,
  unmockedQueriesInRunConsole,
  unverifiedEffectsInCheck,
  unverifiedEffectsInRunConsole,
  holesInRunConsole,
  type Listing,
  type Printed,
  type ScoreSaid,
} from './printed-outputs';

/**
 * A play read on every output that carries a fact: the page, the end of the run, `check`. Each output is held
 * to the expectation, not to the others: two outputs wrong the same way are both caught.
 */
export interface Everywhere {
  readonly report: ReportModel;
  readonly printed: Printed;
}

export interface ScenarioEverywhere extends ScenarioInReport {
  readonly printed: Printed;
}

/** An output that names only the first ones and left this one out: it neither confirms nor contradicts. */
interface Cut {
  readonly cut: true;
}

type Judged = Verdict | Cut;

const CUT: Cut = { cut: true };

const PAGE = 'the report page';
const RUN_CONSOLE = 'the end of the run';
const CHECK = 'check';

export function scoreEverywhere({ report, printed }: Everywhere, expected: Partial<ScoreSaid>): Verdict {
  const score = report.synthesis.score;
  const page: ScoreSaid = {
    coveredCases: score.coveredCases,
    totalCases: score.totalCases,
    writtenCases: score.writtenCases ?? score.coveredCases,
    notPlayedCases: score.notPlayedCases ?? 0,
    failedCases: score.failedCases ?? 0,
  };
  const said = scoreInRunConsole(printed.runConsole);
  return combined([
    [PAGE, scoreDiffers(page, expected)],
    [RUN_CONSOLE, said === undefined ? 'it says no score.' : scoreDiffers(said, expected)],
  ]);
}

export function caseEverywhere({ report, printed }: Everywhere, action: string, kind: string, state: CaseState): Verdict {
  return combined([
    [PAGE, caseShown(report, action, kind, state)],
    [RUN_CONSOLE, caseInListing(missingCasesInRunConsole(printed.runConsole), action, kind, state)],
  ]);
}

export function holeEverywhere(subject: ScenarioEverywhere, system: string): Verdict {
  const { printed, scenario } = subject;
  return combined([
    [PAGE, holeShown(subject, system)],
    [RUN_CONSOLE, holeInRunConsole(subject, system)],
    [CHECK, checkReadTheRun(printed.check) ? namedInListing(unverifiedEffectsInCheck(printed.check), scenario, system, 'as changing') : 'it read no run.'],
  ]);
}

// By use case, the console names the effect under the use case of the scenario, and the scenarios set apart by name.
function holeInRunConsole({ model, printed, scenario }: ScenarioEverywhere, system: string): Judged {
  const named = scenarioInListing(unverifiedEffectsInRunConsole(printed.runConsole), scenario, 'among the scenarios that left an effect unchecked');
  const holes = holesInRunConsole(printed.runConsole);
  if (named === undefined || holes.named.size === 0) return named;
  const actions = model.scenarios.find((each) => each.scenario === scenario)?.actions ?? [];
  if (actions.some((action) => (holes.named.get(action) ?? []).some((effect) => showsSystem(system, effect)))) return undefined;
  return holes.cut ? CUT : `${system} is among the effects of none of ${actions.join(', ') || 'its use cases'}: ${[...holes.named].map(([action, effects]) => `${action} (${effects.join(', ')})`).join(', ')}.`;
}

export function uncalledStubEverywhere(subject: ScenarioEverywhere, stub: string): Verdict {
  const { printed, scenario } = subject;
  return combined([
    [PAGE, uncalledStubShown(subject, stub)],
    [RUN_CONSOLE, scenarioInListing(uncalledStubsInRunConsole(printed.runConsole), scenario, 'among the scenarios that stubbed a call never made')],
    [CHECK, checkReadTheRun(printed.check) ? namedInListing(uncalledStubsInCheck(printed.check), scenario, stub, 'as stubbing') : 'it read no run.'],
  ]);
}

export function unmockedQueryEverywhere(subject: ScenarioEverywhere, operation: string): Verdict {
  const { printed, scenario } = subject;
  return combined([
    [PAGE, unmockedQueryGapShown(subject, operation)],
    [RUN_CONSOLE, scenarioInListing(unmockedQueriesInRunConsole(printed.runConsole), scenario, 'among the scenarios that called a query no stub answered')],
    [CHECK, checkReadTheRun(printed.check) ? namedInListing(unmockedQueriesInCheck(printed.check), scenario, operation, 'as calling') : 'it read no run.'],
  ]);
}

export function noUnmockedQueryEverywhere(subject: ScenarioEverywhere): Verdict {
  const { printed, scenario } = subject;
  return combined([
    [PAGE, noUnmockedQueryGapShown(subject)],
    [RUN_CONSOLE, scenarioLeftOut(unmockedQueriesInRunConsole(printed.runConsole), scenario)],
    [CHECK, checkReadTheRun(printed.check) ? scenarioLeftOut(unmockedQueriesInCheck(printed.check), scenario) : 'it read no run.'],
  ]);
}

function scenarioLeftOut(listing: Listing, scenario: string): Judged {
  if (listing.named.has(scenario)) return `"${scenario}" is among the scenarios that called a query no stub answered.`;
  return listing.cut ? CUT : undefined;
}

/** The outputs that contradict the expectation, each by name, and those that agree. */
function combined(judged: readonly (readonly [string, Judged])[]): Verdict {
  const wrong = judged.filter((entry): entry is readonly [string, string] => typeof entry[1] === 'string');
  if (wrong.length === 0) return undefined;
  const agreeing = judged.filter(([, verdict]) => verdict === undefined).map(([output]) => output);
  const said = wrong.map(([output, verdict]) => `On ${output}: ${verdict}`).join(' ');
  return agreeing.length === 0 ? said : `${said} (${agreeing.join(', ')}: as expected.)`;
}

function scoreDiffers(actual: ScoreSaid, expected: Partial<ScoreSaid>): Verdict {
  const differing = (Object.keys(expected) as (keyof ScoreSaid)[]).filter((field) => actual[field] !== expected[field]);
  if (differing.length === 0) return undefined;
  return `${differing.map((field) => `${field} ${actual[field]}`).join(', ')}, where ${differing.map((field) => `${field} ${expected[field]}`).join(', ')} is expected.`;
}

function caseInListing(listing: Listing, action: string, kind: string, state: CaseState): Judged {
  const missing = listing.named.get(action);
  if (missing === undefined) {
    if (listing.cut) return CUT;
    return state === 'missing' ? `"${action}" is not among the actions missing cases.` : undefined;
  }
  const shownMissing = missing.includes(kind);
  if (shownMissing === (state === 'missing')) return undefined;
  return shownMissing ? `the case ${kind} of "${action}" is said missing, not ${state}.` : `"${action}" misses ${missing.join(', ')}, not ${kind}.`;
}

function scenarioInListing(listing: Listing, scenario: string, where: string): Judged {
  if (listing.named.has(scenario)) return undefined;
  if (listing.cut) return CUT;
  return `"${scenario}" is not ${where}${listing.named.size === 0 ? ' (none is)' : `: ${[...listing.named.keys()].join(', ')}`}.`;
}

function namedInListing(listing: Listing, scenario: string, system: string, how: string): Judged {
  const names = listing.named.get(scenario);
  if (names === undefined) return listing.cut ? CUT : `"${scenario}" is not named ${how} anything.`;
  if (names.some((name) => showsSystem(system, name))) return undefined;
  return `"${scenario}" is named ${how} ${names.join(', ')}, not ${system}.`;
}
