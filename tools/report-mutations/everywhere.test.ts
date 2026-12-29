import { describe, expect, it } from 'vitest';

import { en } from '../../packages/cucumber/src/i18n/catalogs/en';
import { createTranslator } from '../../packages/cucumber/src/i18n/translate';
import { describeLastRun } from '../../packages/cucumber/src/entry-points/cli/run/last-run-findings';
import type { LastRunFindings } from '../../packages/cucumber/src/model/judgements/project/run/gaps/last-run-findings';
import type { ReportModel } from '../../packages/cucumber/src/model/judgements/project/model';
import { formatRunSummary, type RunSummary } from '../../packages/cucumber/src/report/generation/run-summary';
import { caseEverywhere, holeEverywhere, scoreEverywhere, uncalledStubEverywhere, noUnmockedQueryEverywhere, unmockedQueryEverywhere } from './everywhere';
import type { Printed } from './printed-outputs';

const translate = createTranslator(en, 'en');
const nothing = { count: 0, places: [] };
const DELETES = 'A customer deletes the account';
const READ_CUSTOMER = 'customers:directory:readCustomer';

const report = {
  project: '@demo-shop/customers',
  synthesis: { score: { coveredCases: 14, totalCases: 30, percent: 47, actions: 8, complete: 0 } },
  scenarios: [{ scenario: DELETES, key: 'a.feature:3|' + DELETES, actions: ['Delete my account'], inputs: [], effects: [], stateChanges: [] }],
  incompleteness: { scenarios: [{ key: 'a.feature:3|' + DELETES, problems: [{ kind: 'unmockedQuery', line: 3, detail: READ_CUSTOMER }] }] },
  execution: {
    byScenario: {
      ['a.feature:3|' + DELETES]: { status: 'passed', silentEffects: [{ system: 'bus:customers', change: { kind: 'added' } }], uncalledStubs: ['carrier:labels:cancelLabel'] },
    },
  },
  actions: [{ name: 'Delete my account', cases: [{ kind: 'forbidden', expected: true, applies: true, covered: false }, { kind: 'nominal', expected: true, applies: true, covered: true }], dependencies: [] }],
} as unknown as ReportModel;

function runConsole(overrides: Partial<RunSummary> = {}): string {
  const summary: RunSummary = {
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
    missingCases: [{ action: 'Delete my account', names: ['forbidden'] }],
    untestedDependencies: [],
    severalWhen: { count: 0, places: [] },
    unverifiedEffects: { count: 1, places: [DELETES] },
    effectsScope: { executions: 1, judged: 1, scenarios: 1, reasons: [] },
    uncalledStubs: { count: 1, places: [DELETES] },
    missedOutages: nothing,
    unmockedQueries: nothing,
    earlyEmptiness: nothing,
    unprefixedCalls: { count: 0, places: [] },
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
  return formatRunSummary(summary, translate);
}

function check(overrides: Partial<LastRunFindings> = {}): string {
  const findings: LastRunFindings = {
    scenarios: 20,
    notPassed: 0,
    leaks: [],
    unjudgedSuccesses: [],
    unverifiedEffects: [{ scenario: DELETES, names: ['bus:customers'] }],
    missedOutages: [],
    unmockedQueries: [],
    earlyEmptiness: [],
    uncalledStubs: [{ scenario: DELETES, names: ['carrier:labels:cancelLabel'] }],
    ...overrides,
  };
  return describeLastRun(findings, '10/10/26', translate, { executions: 1, judged: 1, scenarios: 1, reasons: [] }, false).join('\n');
}

const printed = (overrides: Partial<Printed> = {}): Printed => ({ runConsole: runConsole(), check: check(), ...overrides });
const everywhere = (overrides: Partial<Printed> = {}) => ({ report, printed: printed(overrides) });
const scenario = (overrides: Partial<Printed> = {}) => ({ model: report, scenario: DELETES, printed: printed(overrides) });

describe('a score expected everywhere', () => {
  it('holds when the page and the end of the run both say it', () => {
    expect(scoreEverywhere(everywhere(), { coveredCases: 14, totalCases: 30 })).toBeUndefined();
  });

  it('names the output that says another score, and the one that agrees', () => {
    const verdict = scoreEverywhere(everywhere({ runConsole: runConsole({ coveredCases: 13 }) }), { coveredCases: 14 });
    expect(verdict).toBe('On the end of the run: coveredCases 13, where coveredCases 14 is expected. (the report page: as expected.)');
  });

  it('fails on an output that should say the score and says none', () => {
    expect(scoreEverywhere(everywhere({ runConsole: '20 scenarios (20 passed)' }), { coveredCases: 14 })).toContain('On the end of the run: it says no score.');
  });

  it('fails on every output wrong the same way, not only on a disagreement', () => {
    const verdict = scoreEverywhere(everywhere(), { coveredCases: 15 });
    expect(verdict).toContain('On the report page:');
    expect(verdict).toContain('On the end of the run:');
  });
});

describe('a case expected everywhere', () => {
  it('holds when the page and the end of the run both say it missing', () => {
    expect(caseEverywhere(everywhere(), 'Delete my account', 'forbidden', 'missing')).toBeUndefined();
  });

  it('holds a covered case the end of the run does not list among the missing', () => {
    expect(caseEverywhere(everywhere(), 'Delete my account', 'nominal', 'covered')).toBeUndefined();
  });

  it('fails when the end of the run does not list an action whose case is missing', () => {
    expect(caseEverywhere(everywhere({ runConsole: runConsole({ missingCases: [] }) }), 'Delete my account', 'forbidden', 'missing')).toContain(
      'On the end of the run: "Delete my account" is not among the actions missing cases.',
    );
  });

  it('is not judged on an end of run that listed only the first actions and left this one out', () => {
    const others = Array.from({ length: 6 }, (_, index) => ({ action: `Action ${index}`, names: ['forbidden', 'notFound'] }));
    expect(caseEverywhere(everywhere({ runConsole: runConsole({ missingCases: others }) }), 'Delete my account', 'forbidden', 'missing')).toBeUndefined();
  });
});

describe('a hole expected everywhere', () => {
  it('holds when the page, the end of the run and check all show it', () => {
    expect(holeEverywhere(scenario(), 'bus:customers')).toBeUndefined();
  });

  it('names check when it does not name the system', () => {
    expect(holeEverywhere(scenario({ check: check({ unverifiedEffects: [{ scenario: DELETES, names: ['db:customers.customers'] }] }) }), 'bus:customers')).toBe(
      `On check: "${DELETES}" is named as changing db:customers.customers, not bus:customers. (the report page, the end of the run: as expected.)`,
    );
  });

  it('fails on check when it read no run', () => {
    expect(holeEverywhere(scenario({ check: translate('check.lastRun.none') }), 'bus:customers')).toContain('On check: it read no run.');
  });

  it('is not judged on an end of run that named only the first scenarios', () => {
    const cut = runConsole({ unverifiedEffects: { count: 4, places: ['One', 'Two', 'Three', DELETES] } });
    expect(holeEverywhere(scenario({ runConsole: cut }), 'bus:customers')).toBeUndefined();
  });
});

describe('a hole expected everywhere, the end of the run counting by use case', () => {
  const byUseCase = (action: string, effect: string, checkedElsewhere: readonly string[] = []) =>
    runConsole({ unverifiedByUseCase: { holes: [{ action, gaps: [{ system: effect, change: 'created', samples: [], example: { scenario: DELETES, feature: 'a.feature' }, producers: [] }] }], checkedElsewhere: checkedElsewhere.map((scenario) => ({ scenario, names: [] })), severalUseCases: [], unsorted: [] } as never });

  it('holds when the end of the run lists the effect under the use case of the scenario', () => {
    expect(holeEverywhere(scenario({ runConsole: byUseCase('Delete my account', 'bus:customers') }), 'bus:customers')).toBeUndefined();
  });

  it('holds when the end of the run names the scenario apart, its effect checked by another scenario', () => {
    expect(holeEverywhere(scenario({ runConsole: byUseCase('Sign in', 'db:customers.customers', [DELETES]) }), 'bus:customers')).toBeUndefined();
  });

  it('names the end of the run when the effect is listed under another use case only', () => {
    expect(holeEverywhere(scenario({ runConsole: byUseCase('Sign in', 'bus:customers') }), 'bus:customers')).toContain('On the end of the run: bus:customers is among the effects of none of Delete my account');
  });
});

describe('an uncalled stub expected everywhere', () => {
  it('holds when the page, the end of the run and check all show it', () => {
    expect(uncalledStubEverywhere(scenario(), 'carrier:labels:cancelLabel')).toBeUndefined();
  });

  it('names the end of the run when it leaves the scenario out', () => {
    expect(uncalledStubEverywhere(scenario({ runConsole: runConsole({ uncalledStubs: nothing }) }), 'carrier:labels:cancelLabel')).toContain(
      `On the end of the run: "${DELETES}" is not among the scenarios that stubbed a call never made (none is).`,
    );
  });
});

describe('a query called without a stub expected everywhere', () => {
  const said = { runConsole: runConsole({ unmockedQueries: { count: 1, places: [DELETES] } }), check: check({ unmockedQueries: [{ scenario: DELETES, names: [READ_CUSTOMER] }] }) };

  it('holds when the incomplete screen, the end of the run and check all say it', () => {
    expect(unmockedQueryEverywhere(scenario(said), READ_CUSTOMER)).toBeUndefined();
  });

  it('names each output that leaves the scenario out', () => {
    const verdict = unmockedQueryEverywhere(scenario(), READ_CUSTOMER);

    expect(verdict).toContain(`On the end of the run: "${DELETES}" is not among the scenarios that called a query no stub answered (none is).`);
    expect(verdict).toContain('On check:');
  });

  it('fails on the page when the scenario is reproached with another operation', () => {
    expect(unmockedQueryEverywhere(scenario(said), 'catalog:products:readProduct')).toContain('On the report page: No query called without a stub on catalog:products:readProduct');
  });

  it('holds that none is reproached only when no output names the scenario', () => {
    const clean = { ...report, incompleteness: { scenarios: [] } } as unknown as ReportModel;

    expect(noUnmockedQueryEverywhere({ model: clean, scenario: DELETES, printed: printed() })).toBeUndefined();
    expect(noUnmockedQueryEverywhere({ model: clean, scenario: DELETES, printed: printed(said) })).toContain('On the end of the run:');
    expect(noUnmockedQueryEverywhere(scenario())).toContain('On the report page:');
  });
});
