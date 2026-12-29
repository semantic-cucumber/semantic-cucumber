import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { buildExecution, type ScenarioRun } from '../../../../src/model/facts/run/execution';
import { scenarioKey } from '../../../../src/vocabulary/scenario-identity';
import { describeLastRun } from '../../../../src/entry-points/cli/run/last-run-findings';
import { effectsScopeOf } from '../../../../src/model/judgements/project/run/effects-scope';
import { lastRunFindings } from '../../../../src/model/judgements/project/run/gaps/last-run-findings';

const en = createTranslator(CATALOGS.en, 'en');
const defaultWay = (): string => 'the address';
const EVERY_ONE_JUDGED = { executions: 1, judged: 1, scenarios: 1, reasons: [] };
const UNDECLARED_ROUTES = 'A call to an undeclared route is not counted here, and the Box of the scenario shows it apart.';

const run = (scenario: string, extra: Partial<ScenarioRun> = {}): ScenarioRun => ({ feature: 'orders.feature', line: 1, scenario, status: 'passed', ...extra }) as unknown as ScenarioRun;

describe('what check repeats of the last run', () => {
  it('names apart the failures a scenario posed and its act never met (d27)', () => {
    const findings = lastRunFindings([run('List while inventory is down', { outages: [{ system: 'inventory:reservations', met: [], missed: ['inventory:reservations'] }] })], [], defaultWay);

    expect(findings.missedOutages).toEqual([{ scenario: 'List while inventory is down', names: ['inventory:reservations'] }]);
    expect(findings.uncalledStubs).toEqual([]);
    expect(describeLastRun(findings, 'today', en, EVERY_ONE_JUDGED, false)).toContain('⚠ 1 scenario puts down a dependency its When never meets: it does not test how the service reacts to that failure.');
  });

  it('names the query a scenario called without a stub, a failed scenario as a passed one, with the two ways out', () => {
    const findings = lastRunFindings([run('Order a product no longer sold', { status: 'failed', unmockedQueries: [{ operation: 'catalog:products:readProduct', method: 'GET', path: '/products/mug-old', count: 1, samples: [] }] })], [], defaultWay);
    const said = describeLastRun(findings, 'today', en, EVERY_ONE_JUDGED, false);

    expect(findings.unmockedQueries).toEqual([{ scenario: 'Order a product no longer sold', names: ['catalog:products:readProduct'] }]);
    expect(said).toContain("⚠ 1 scenario calls a query no stub answers, and gets the mock server's own response.");
    expect(said).toContain('    Order a product no longer sold   catalog:products:readProduct');
    expect(said).toContain('  → Prepare this call in a Given if the use case needs it. If a Given already prepares it, the filter of its stub (whenParams, whenBody or headers) does not recognise the call, and the Box shows the call received to compare with that filter. Otherwise, this call should not be made.');
  });

  it('names after a stub the way of doing it went uncalled in, when the other way of the scenario called it', () => {
    const findings = lastRunFindings([run('Add a product to the cart'), run('Add a product to the cart · via the Cart tab', { uncalledStubs: ['catalog:read'] })], [], defaultWay);

    expect(describeLastRun(findings, 'today', en, EVERY_ONE_JUDGED, false)).toContain('    Add a product to the cart   catalog:read (via the Cart tab)');
  });

  it('dates the section, names the scenarios in a column, and says what to do', () => {
    const findings = lastRunFindings([run('Remind', { uncalledStubs: ['customers:readCustomer'] }), run('Accept access', { uncalledStubs: ['customers:me'] })], [], defaultWay);

    expect(describeLastRun(findings, '10/5/26, 2:32 PM', en, EVERY_ONE_JUDGED, false)).toEqual([
      'From the last run (10/5/26, 2:32 PM, 2 scenarios)',
      '',
      '⚠ 2 scenarios set up a stub the service never called, from its setup to the end of the scenario.',
      '    Remind          customers:readCustomer',
      '    Accept access   customers:me',
      '  → Four causes are possible. The application did not take the path that makes this call. It kept the answer in a cache the suite does not reset. In that case, empty an external cache in the reset() of its view, and turn off for the tests a cache kept in the memory of the service. It makes the call after the end of the scenario. The route of the stub is not the one it calls, or the scenario does not need this stub.',
    ]);
  });

  it('names the successes no scope could judge, with the resource and the cause, as the end of the run does', () => {
    const findings = lastRunFindings(
      [run('Read the order')],
      [{ scenario: 'Read the order', feature: 'f', reading: 'unjudgedSuccess', resource: 'order', cause: 'resourceWithoutScope' }],
      defaultWay,
    );

    expect(describeLastRun(findings, 'today', en, EVERY_ONE_JUDGED, false)).toEqual([
      'From the last run (today, 1 scenario)',
      '',
      '⚠ 1 scenario succeeded where no scope could judge its access:',
      '    Read the order   "order": no ResourceInScope declares it',
      "  → Declare the resource's scope (Given.ResourceInScope) and the actor's: until then the success says nothing of who may do it.",
    ]);
  });

  it('names five scenarios at most, and says how many more', () => {
    const runs = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((name) => run(name, { uncalledStubs: ['x'] }));

    expect(describeLastRun(lastRunFindings(runs, [], defaultWay), 'today', en, EVERY_ONE_JUDGED, false)).toContain('    … and 2 others');
  });

  it('never says a run clean when its scenarios did not pass, and says they were not judged', () => {
    const runs = [run('A', { status: 'failed' }), run('B', { status: 'failed' })];

    expect(describeLastRun(lastRunFindings(runs, [], defaultWay), 'today', en, effectsScopeOf(runs), false)).toEqual([
      'From the last run (today, 2 scenarios)',
      '',
      '⚠ 2 scenarios did not pass: the library did not judge the changes made while they ran.',
    ]);
  });

  it('says how many scenarios were not judged before what the others found', () => {
    const runs = [run('Remind', { uncalledStubs: ['customers:readCustomer'] }), run('Cancel', { status: 'skipped' })];

    expect(describeLastRun(lastRunFindings(runs, [], defaultWay), 'today', en, effectsScopeOf(runs), false).slice(0, 4)).toEqual([
      'From the last run (today, 2 scenarios)',
      '',
      '⚠ 1 scenario did not pass: the library did not judge the changes made while it ran.',
      '',
    ]);
  });

  it('names a scenario that did not pass among the rules, under the title, once another rule set a scenario apart', () => {
    const runs = [run('Remind'), run('Cancel', { status: 'failed' }), run('The order is confirmed', { effectsNotJudged: 'eventReceived' })];

    expect(describeLastRun(lastRunFindings(runs, [], defaultWay), 'today', en, effectsScopeOf(runs), false).slice(0, 2)).toEqual([
      'From the last run (today, 3 scenarios)',
      `  The only scenario judged, out of 3, left no unverified effect on a declared system. ${UNDECLARED_ROUTES} A scenario that did not pass is not judged on its effects. Scenarios triggered by a message are not judged on their effects.`,
    ]);
  });

  it('says a clean run in one line, so that it reads apart from no run at all', () => {
    expect(describeLastRun(lastRunFindings([run('A')], [], defaultWay), 'today', en, EVERY_ONE_JUDGED, false)).toEqual([
      '✔ Last run (today, 1 scenario): no change left unchecked, no stub left uncalled, no access out of scope.',
    ]);
  });

  it('says under a clean run that what plain Cucumber steps do is not covered, while some remain', () => {
    expect(describeLastRun(lastRunFindings([run('A')], [], defaultWay), 'today', en, EVERY_ONE_JUDGED, true)).toEqual([
      '✔ Last run (today, 1 scenario): no change left unchecked, no stub left uncalled, no access out of scope.',
      '  This result does not cover what plain Cucumber steps do, which the library does not analyse.',
    ]);
  });

  it('no longer says of a clean run that no change was left unchecked once some scenarios were not judged, and names the rule', () => {
    const runs = [run('Cancel an order'), run('The order is confirmed', { effectsNotJudged: 'eventReceived' })];

    expect(describeLastRun(lastRunFindings(runs, [], defaultWay), 'today', en, effectsScopeOf(runs), false)).toEqual([
      '✔ Last run (today, 2 scenarios): no stub left uncalled, no access out of scope.',
      `  The only scenario judged, out of 2, left no unverified effect on a declared system. ${UNDECLARED_ROUTES} Scenarios triggered by a message are not judged on their effects.`,
    ]);
  });

  it('says under the title of the findings that plain steps are not covered, then what the count of the effects covers', () => {
    const runs = [run('Remind', { silentEffects: [{ system: 'orders', kind: 'write', table: 'orders' }] } as never), run('Bill', { effectsNotJudged: 'formerStep' })];

    expect(describeLastRun(lastRunFindings(runs, [], defaultWay), 'today', en, effectsScopeOf(runs), true).slice(0, 3)).toEqual([
      'From the last run (today, 2 scenarios)',
      '  This result does not cover what plain Cucumber steps do, which the library does not analyse.',
      '  This count covers the only scenario judged, out of 2. A scenario with a step, from the When on, that is plain or plays a .forLegacyScenarios body is not judged on its effects.',
    ]);
  });
});

describe('the unchecked effects check repeats by use case, when the model knows its use cases', () => {
  const fr = createTranslator(CATALOGS.fr, 'fr');
  const FEATURE = 'test/features/ordering/cancel-order.feature';
  const audit = { system: 'db:audit.events', change: 'created', samples: [] };
  const cancelled = (scenario: string, line: number, effects: Record<string, unknown>) => ({ feature: FEATURE, line, scenario, status: 'passed', durationMs: 1, ...effects }) as unknown as ScenarioRun;
  const cancelling = (scenario: string, line: number) => ({ key: scenarioKey(FEATURE, line, scenario), feature: FEATURE, scenario, actions: ['Cancel an order'], outcomes: ['200'], gherkin: [] });

  it('names each effect of a use case with the scenarios that leave it, then apart the scenario whose effect another one checks', () => {
    const runs = [
      cancelled('Alice cancels an order', 3, { silentEffects: [audit] }),
      cancelled('Bob cancels an order', 9, { silentEffects: [audit] }),
      cancelled('Carol cancels a paid order', 15, { silentEffects: [{ system: 'db:shop.refunds', change: 'created', samples: [] }] }),
      cancelled('Dan refunds a paid order', 21, { observedEffects: [{ system: 'db:shop.refunds', change: 'created', samples: [] }] }),
    ];
    const scenariosWithOneAct = [cancelling('Alice cancels an order', 3), cancelling('Bob cancels an order', 9), cancelling('Carol cancels a paid order', 15), cancelling('Dan refunds a paid order', 21)];
    const findings = lastRunFindings(runs, [], defaultWay, { scenariosWithOneAct, scenariosOfSeveralActs: [], execution: buildExecution(runs) });

    expect(describeLastRun(findings, "aujourd'hui", fr, { executions: 4, judged: 4, scenarios: 4, reasons: [] }, false).slice(1)).toEqual([
      '',
      '⚠ 1 effet observé mais non vérifié dans les scénarios exécutés (1 use case concerné) :',
      '    Cancel an order',
      '      db:audit.events',
      '        Alice cancels an order',
      '        Bob cancels an order',
      '',
      "⚠ Dans 1 scénario, des effets observés ne sont pas vérifiés, mais d'autres scénarios du même use case les vérifient :",
      '    Carol cancels a paid order   db:shop.refunds',
      "  → Vérifiez ce qui a changé par une phrase d'effet, ou dites que ça ne doit pas changer.",
    ]);
  });
});
