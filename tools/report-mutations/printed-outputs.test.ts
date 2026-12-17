import { describe, expect, it } from 'vitest';

import { en } from '../../packages/cucumber/src/i18n/catalogs/en';
import { createTranslator } from '../../packages/cucumber/src/i18n/translate';
import { describeLastRun } from '../../packages/cucumber/src/entry-points/cli/run/last-run-findings';
import { formatRunSummary, type RunSummary } from '../../packages/cucumber/src/report/generation/run-summary';
import { countOf } from './printed-lines';
import {
  checkReadTheRun,
  missingCasesInRunConsole,
  runConsoleNamesUnverifiedEffectsOf,
  scoreInRunConsole,
  uncalledStubsInCheck,
  uncalledStubsInRunConsole,
  uncalledStubsRemedyInCheck,
  unmockedQueriesInCheck,
  unmockedQueriesInRunConsole,
  unverifiedEffectsInCheck,
  unverifiedEffectsInRunConsole,
} from './printed-outputs';

// The outputs are written by the lib's own formatters: a reader that drifts from them fails here, not on a play.
const translate = createTranslator(en, 'en');

const nothing = { count: 0, places: [] };

function summary(overrides: Partial<RunSummary> = {}): RunSummary {
  return {
    coveredCases: 14,
    totalCases: 30,
    percent: 47,
    ofThePlayedPart: false,
    actions: 8,
    events: 0,
    writtenCases: 14,
    notPlayedCases: 0,
    notPlayedThroughWayCases: 0,
    waysOutsideRun: 0,
    failedCases: 0,
    unprovenCases: [],
    missingCases: [],
    untestedDependencies: [],
    severalWhen: nothing,
    unverifiedEffects: nothing,
    effectsScope: EVERY_ONE_JUDGED,
    uncalledStubs: nothing,
    missedOutages: nothing,
    unmockedQueries: nothing,
    unprefixedCalls: nothing,
    unmeasuredSystems: nothing,
    convertedRegexGroups: nothing,
    leaks: nothing,
    openToAnonymous: nothing,
    unjudgedSuccesses: [],
    computedValues: nothing,
    unfollowedValues: nothing,
    orphanDomains: nothing,
    ...overrides,
  };
}

const endOfRun = (overrides: Partial<RunSummary>) => `20 scenarios (20 passed)\n\n${formatRunSummary(summary(overrides), translate)}\n\n✔ 20 scenarios passed`;

const scenarios = (count: number) => Array.from({ length: count }, (_, index) => `Scenario ${index + 1}`);

const EVERY_ONE_JUDGED = { executions: 1, judged: 1, scenarios: 1, reasons: [] };
const SOME_SET_APART = { executions: 3, judged: 1, scenarios: 3, reasons: ['formerStep' as const] };

describe('the end of a run, read back', () => {
  it('gives the score, and as many cases written as proven when it says no gap', () => {
    expect(scoreInRunConsole(endOfRun({}))).toEqual({ coveredCases: 14, totalCases: 30, writtenCases: 14, notPlayedCases: 0, failedCases: 0 });
  });

  it('gives the cases written, not played on the stack and covered only by a failed scenario', () => {
    const printed = endOfRun({ coveredCases: 1, totalCases: 6, writtenCases: 7, notPlayedCases: 5, failedCases: 1, stack: 'postgres,rabbit' });
    expect(scoreInRunConsole(printed)).toEqual({ coveredCases: 1, totalCases: 6, writtenCases: 7, notPlayedCases: 5, failedCases: 1 });
  });

  it('reads the cases not played by a run that names no stack', () => {
    expect(scoreInRunConsole(endOfRun({ coveredCases: 2, writtenCases: 3, notPlayedCases: 1 }))?.notPlayedCases).toBe(1);
  });

  it('reads the cases written through a way the run did not play among those it did not play', () => {
    const printed = endOfRun({ coveredCases: 1, totalCases: 6, writtenCases: 4, notPlayedCases: 3, notPlayedThroughWayCases: 2, stack: 'mysql,kafka' });
    expect(scoreInRunConsole(printed)?.notPlayedCases).toBe(3);
  });

  it('has no score to give when the run printed none', () => {
    expect(scoreInRunConsole('20 scenarios (20 failed)')).toBeUndefined();
  });

  it('names the scenarios that stubbed a call never made, and tells when it named only the first ones', () => {
    expect(uncalledStubsInRunConsole(endOfRun({ uncalledStubs: { count: 2, places: scenarios(2) } }))).toEqual({
      named: new Map([
        ['Scenario 1', []],
        ['Scenario 2', []],
      ]),
      cut: false,
    });
    const cut = uncalledStubsInRunConsole(endOfRun({ uncalledStubs: { count: 4, places: scenarios(4) } }));
    expect([...cut.named.keys()]).toEqual(['Scenario 1', 'Scenario 2', 'Scenario 3']);
    expect(cut.cut).toBe(true);
  });

  it('names the scenarios that called a query no stub answered', () => {
    expect([...unmockedQueriesInRunConsole(endOfRun({ unmockedQueries: { count: 2, places: scenarios(2) } })).named.keys()]).toEqual(['Scenario 1', 'Scenario 2']);
    expect(unmockedQueriesInRunConsole(endOfRun({})).named.size).toBe(0);
  });

  it('names the scenarios that left an effect unchecked, without the scenarios not migrated said beside them', () => {
    const listing = unverifiedEffectsInRunConsole(endOfRun({ unverifiedEffects: { count: 1, places: ['A wrong password is refused'] }, effectsScope: SOME_SET_APART }));
    expect([...listing.named.keys()]).toEqual(['A wrong password is refused']);
  });

  it('tells a scenario whose name holds a comma among those that left an effect unchecked', () => {
    const printed = endOfRun({ unverifiedEffects: { count: 2, places: ['The stock is reserved, the order is confirmed', 'An order is cancelled'] } });

    expect(runConsoleNamesUnverifiedEffectsOf(printed, 'The stock is reserved, the order is confirmed')).toBe(true);
    expect(runConsoleNamesUnverifiedEffectsOf(printed, 'A gift wrapped order is recorded as such')).toBe(false);
  });

  it('names nothing when the run says nothing of it', () => {
    expect(uncalledStubsInRunConsole(endOfRun({})).named.size).toBe(0);
    expect(unverifiedEffectsInRunConsole(endOfRun({})).named.size).toBe(0);
  });

  it('gives the cases each action misses by kind, the first actions only', () => {
    const missingCases = ['Read', 'Write', 'Delete', 'List', 'Sign in', 'Sign out'].map((action) => ({ action, names: ['unauthenticated', 'notFound'] }));
    const listing = missingCasesInRunConsole(endOfRun({ missingCases }));
    expect(listing.named.get('Read')).toEqual(['unauthenticated', 'notFound']);
    expect(listing.named.has('Sign out')).toBe(false);
    expect(listing.cut).toBe(true);
  });

  it('reads a count printed with a thousands separator', () => {
    expect(countOf('1,234')).toBe(1234);
  });
});

describe('check, read back', () => {
  const findings = {
    scenarios: 20,
    notPassed: 0,
    leaks: [],
    unjudgedSuccesses: [],
    unverifiedEffects: [{ scenario: 'A customer deletes the account', names: ['bus:customers', 'db:customers.customers'] }],
    uncalledStubs: scenarios(7).map((scenario) => ({ scenario, names: ['carrier:labels:cancelLabel'] })),
    missedOutages: [],
    unmockedQueries: [{ scenario: 'A product no longer sold is refused', names: ['catalog:products:readProduct'] }],
  };
  const printed = `Checked 6 .feature files.\n\n${describeLastRun(findings, '10/10/26', translate, EVERY_ONE_JUDGED, false).join('\n')}\n\n✔ No problem in the analysis.`;

  it('names each scenario that changed something unchecked, with the systems it changed', () => {
    expect(unverifiedEffectsInCheck(printed).named.get('A customer deletes the account')).toEqual(['bus:customers', 'db:customers.customers']);
  });

  it('reads the scenarios that changed something unchecked, the line on plain Cucumber steps said above them', () => {
    const scoped = describeLastRun(findings, '10/10/26', translate, SOME_SET_APART, true).join('\n');

    expect([...unverifiedEffectsInCheck(scoped).named.keys()]).toEqual(['A customer deletes the account']);
  });

  it('names each scenario that stubbed a call never made, with its stubs, the first ones only', () => {
    const listing = uncalledStubsInCheck(printed);
    expect(listing.named.get('Scenario 1')).toEqual(['carrier:labels:cancelLabel']);
    expect(listing.named.size).toBe(5);
    expect(listing.cut).toBe(true);
  });

  it('names each scenario that called a query no stub answered, with the operations it called', () => {
    expect(unmockedQueriesInCheck(printed).named.get('A product no longer sold is refused')).toEqual(['catalog:products:readProduct']);
  });

  it('gives the advice closing the list of stubs never called', () => {
    expect(uncalledStubsRemedyInCheck(printed)).toBe(translate('check.lastRun.uncalled.remedy').trim());
    expect(uncalledStubsRemedyInCheck('✔ No problem in the analysis.')).toBeUndefined();
  });

  it('read the run when it says so, even a run that found nothing', () => {
    expect(checkReadTheRun(printed)).toBe(true);
    expect(checkReadTheRun(describeLastRun({ ...findings, unverifiedEffects: [], uncalledStubs: [] }, '10/10/26', translate, EVERY_ONE_JUDGED, false).join('\n'))).toBe(true);
    expect(checkReadTheRun(describeLastRun({ ...findings, unverifiedEffects: [], uncalledStubs: [] }, '10/10/26', translate, SOME_SET_APART, true).join('\n'))).toBe(true);
    expect(checkReadTheRun(translate('check.lastRun.none'))).toBe(false);
  });
});
