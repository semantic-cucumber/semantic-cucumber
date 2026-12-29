import { CATALOGS, createTranslator } from '../../../src/i18n';
import { describe, expect, it } from 'vitest';
import { observationGapLines, hasObservationGaps, observationGapsOf, observedRunsNotice } from '../../../src/report/generation/observation-gaps';
import { buildExecution, type ScenarioRun } from '../../../src/model/facts/run/execution';
import { unverifiedEffectsByUseCaseOf } from '../../../src/model/judgements/project/run/gaps/unverified-effects-by-use-case';
import { scenarioKey } from '../../../src/vocabulary/scenario-identity';

const en = createTranslator(CATALOGS.en, 'en');
const effect = { system: 'db:shop.orders' };
const played = { feature: 'features/orders/place.feature', line: 3 };

describe('what the observation of a run found, said without the report', () => {
  it('says the passed scenario that left an effect unchecked, the mock never called and the dependency never met', () => {
    const notice = observedRunsNotice(
      [
        { ...played, scenario: 'An order is placed', status: 'passed', silentEffects: [effect] },
        { ...played, scenario: 'A label is mocked', status: 'passed', uncalledStubs: ['carrier:labels:createLabel'] },
        { ...played, scenario: 'Nothing is saved', status: 'passed', earlyEmptiness: [{ line: 6, text: 'nothing is saved' }] },
        { ...played, scenario: 'The carrier is down', status: 'passed', outages: [{ system: 'carrier:labels', met: [], missed: ['carrier:labels:createLabel'] }] },
      ],
      ['shopCache'],
      en,
    );

    expect(notice.split('\n')).toEqual([
      '',
      '1 scenario left an effect that no effect phrase checks (for example .createdIn or .updatedIn): An order is placed',
      '1 scenario set up a stub the service never called, from its setup to the end of the scenario: A label is mocked',
      '1 scenario put down a dependency its When never met: The carrier is down',
      '⚠ 1 scenario checked an emptiness that was true from the first read, perhaps before the page was drawn. See once.shown: Nothing is saved',
      '1 declared system no phrase measures: shopCache',
    ]);
  });

  // It stopped before the phrase that would have checked it: the effect is unreached, not unverified. A red scenario is
  // seen without a line on its scope.
  it('leaves out the effect of a scenario that did not pass, and says nothing of it', () => {
    expect(observedRunsNotice([{ ...played, scenario: 'An order is placed', status: 'failed', silentEffects: [effect] }], [], en)).toBe('');
  });

  it('counts a scenario once whatever its ways, and names the way its gap showed in when the other did not leave it', () => {
    const notice = observationGapsOf(
      [
        { ...played, scenario: 'An order is placed', status: 'passed', silentEffects: [effect] },
        { ...played, scenario: 'An order is placed · via the legacy route', status: 'passed', silentEffects: [effect] },
        { ...played, line: 9, scenario: 'An order is cancelled', status: 'passed' },
        { ...played, line: 9, scenario: 'An order is cancelled · via the legacy route', status: 'passed', uncalledStubs: ['carrier:labels:cancelLabel'] },
      ],
      () => 'the current route',
    );

    expect(notice.unverifiedEffects).toEqual({ count: 1, places: ['An order is placed'] });
    expect(notice.uncalledStubs).toEqual({ count: 1, places: ['An order is cancelled (via the legacy route)'] });
  });

  it('warns of an emptiness read before anything was drawn, with the mark of a warning', () => {
    const gaps = observationGapsOf([{ ...played, scenario: 'Nothing is saved', status: 'passed', earlyEmptiness: [{ line: 6, text: 'nothing is saved' }] }], () => 'the current route');

    expect(gaps.earlyEmptiness).toEqual({ count: 1, places: ['Nothing is saved'] });
    expect(hasObservationGaps(gaps)).toBe(true);
  });

  it('says on how many scenarios its finding bears, even with nothing found, and the rule that set the others apart', () => {
    const notice = observedRunsNotice(
      [
        { ...played, scenario: 'An order is placed', status: 'passed' },
        { ...played, line: 9, scenario: 'A confirmed order is shipped', status: 'passed', effectsNotJudged: 'eventReceived' },
        { ...played, line: 15, scenario: 'A cancelled order is not shipped', status: 'passed', effectsNotJudged: 'eventReceived' },
      ],
      [],
      en,
    );

    expect(notice.split('\n')).toEqual([
      '',
      'The only scenario judged, out of 3, left no unverified effect on a declared system. A call to an undeclared route is not counted here, and the Box of the scenario shows it apart. Scenarios triggered by a message are not judged on their effects.',
    ]);
  });

  it('counts executions, and says why there are more than scenarios, once a scenario was played by several ways of doing', () => {
    const notice = observedRunsNotice(
      [
        { ...played, scenario: 'An order is placed', status: 'passed', silentEffects: [effect] },
        { ...played, scenario: 'An order is placed · via the legacy route', status: 'passed' },
        { ...played, line: 9, scenario: 'A confirmed order is shipped', status: 'passed', effectsNotJudged: 'eventReceived' },
      ],
      [],
      en,
    );

    expect(notice.split('\n')).toEqual([
      '',
      '1 scenario left an effect that no effect phrase checks (for example .createdIn or .updatedIn): An order is placed (via default)',
      '   This count covers the 2 executions judged, out of 3. Scenarios triggered by a message are not judged on their effects.',
      '     A scenario has several executions when one of its steps has several ways of doing (.via).',
    ]);
  });

  it('says nothing of its scope when every execution was judged', () => {
    expect(observedRunsNotice([{ ...played, scenario: 'An order is placed', status: 'passed' }], [], en)).toBe('');
  });
});

describe('a query called without a mock, said without the report', () => {
  const unmocked = { operation: 'catalog:products:readProduct' };

  it('names the scenario, and none a message triggers', () => {
    const notice = observedRunsNotice(
      [
        { ...played, scenario: 'A product no longer sold is refused', status: 'passed', unmockedQueries: [unmocked] },
        { ...played, line: 9, scenario: 'A confirmed order is shipped', status: 'passed', unmockedQueries: [unmocked], receivedEvents: [{ id: 'order.confirmed' }] },
      ],
      [],
      en,
    );

    expect(notice).toContain('1 scenario called a query no stub answered, and the mock server returned its own response: A product no longer sold is refused');
  });
});

describe('the unchecked effects said by use case, when the run knows its use cases', () => {
  const fr = createTranslator(CATALOGS.fr, 'fr');
  const FEATURE = 'test/features/ordering/cancel-order.feature';
  const audit = { system: 'db:audit.events', change: 'created', samples: [] };
  const orders = { system: 'db:shop.orders', change: 'updated', samples: [] };
  const cancelled = (scenario: string, line: number, effects: Record<string, unknown>) => ({ feature: FEATURE, line, scenario, status: 'passed', durationMs: 1, ...effects }) as unknown as ScenarioRun;
  const cancelling = (scenario: string, line: number) => ({ key: scenarioKey(FEATURE, line, scenario), feature: FEATURE, scenario, actions: ['Cancel an order'], outcomes: ['200'], gherkin: [] });
  const EVERY_ONE_JUDGED = { executions: 3, judged: 3, scenarios: 3, reasons: [] };

  function linesOf(runs: readonly ScenarioRun[], scenariosWithOneAct: readonly ReturnType<typeof cancelling>[], scenariosOfSeveralActs: readonly ReturnType<typeof cancelling>[] = [], readAsState = 0): string[] {
    const gaps = { ...observationGapsOf(runs, () => 'by default'), readAsState, unverifiedByUseCase: unverifiedEffectsByUseCaseOf(runs, { scenariosWithOneAct, scenariosOfSeveralActs, execution: buildExecution(runs) }, () => 'by default') };
    return observationGapLines(gaps, EVERY_ONE_JUDGED, fr);
  }

  it('counts the effects of each use case first, then apart the scenarios whose effects another scenario of the use case checks', () => {
    const runs = [
      cancelled('Alice cancels an order', 3, { silentEffects: [audit, orders] }),
      cancelled('Bob cancels an order', 9, { silentEffects: [audit, orders] }),
      cancelled('Carol cancels a paid order', 15, { silentEffects: [{ system: 'db:shop.refunds', change: 'created', samples: [] }] }),
      cancelled('Dan refunds a paid order', 21, { observedEffects: [{ system: 'db:shop.refunds', change: 'created', samples: [] }] }),
    ];

    expect(linesOf(runs, [cancelling('Alice cancels an order', 3), cancelling('Bob cancels an order', 9), cancelling('Carol cancels a paid order', 15), cancelling('Dan refunds a paid order', 21)])).toEqual([
      '2 effets observés mais non vérifiés dans les scénarios exécutés (1 use case concerné) :',
      '  Cancel an order   2 effets : db:audit.events, db:shop.orders',
      "Dans 1 scénario, des effets observés ne sont pas vérifiés, mais d'autres scénarios du même use case les vérifient : Carol cancels a paid order",
    ]);
  });

  it('says the scenarios whose Whens play several use cases on their own line', () => {
    expect(linesOf([cancelled('Alice cancels then reorders', 3, { silentEffects: [audit] })], [], [cancelling('Alice cancels then reorders', 3)])).toEqual([
      'Dans 1 scénario, des effets observés ne sont pas vérifiés, et ses When jouent plusieurs use cases : Alice cancels then reorders',
    ]);
  });

  it('advises on the state phrases under the first line on the effects left, whether a use case holds one or not', () => {
    const alone = [cancelled('Alice cancels an order', 3, { silentEffects: [audit] })];
    const elsewhere = [cancelled('Alice cancels an order', 3, { silentEffects: [audit] }), cancelled('Bob cancels an order', 9, { observedEffects: [audit] })];
    const advice = "   Dans 1 scénario, une phrase d'état lit un effet non vérifié. Passez-la en phrase d'effet.";

    expect([
      linesOf(alone, [cancelling('Alice cancels an order', 3)], [], 1)[1],
      linesOf(elsewhere, [cancelling('Alice cancels an order', 3), cancelling('Bob cancels an order', 9)], [], 1)[1],
    ]).toEqual([advice, advice]);
  });
});

