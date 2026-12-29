import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../../../src/i18n';
import type { Unobserved } from '../../../../../../src/model/facts/run/observed-run';
import { unobservedIn, unobservedNoticesOf, unobservedOfRun, type ScenarioUnobserved } from '../../../../../../src/model/judgements/project/run/unobserved/unobserved-notices';

const en = createTranslator(CATALOGS.en, 'en');
const refused = (cause: string): Unobserved => ({ reason: 'channelRefused', system: 'ws:live', cause });
const late: Unobserved = { reason: 'busLate', system: 'default', waitedMs: 500 };
const saidOf = (...scenarios: Omit<ScenarioUnobserved, 'key'>[]) => unobservedNoticesOf(scenarios.map((scenario) => ({ key: scenario.scenario, ...scenario }))).map(({ text }) => en(text.key, text.params));

describe('what a run says it could not observe', () => {
  it('is nothing when it saw every system', () => {
    expect(unobservedNoticesOf([])).toEqual([]);
  });

  it('is one sentence per cause, whatever the scenarios it touched, the first refusal saying why', () => {
    const said = saidOf({ scenario: 'a', unobserved: [refused('The connection was refused (401).'), late] }, { scenario: 'b', unobserved: [refused('Another refusal.')] });

    expect(said).toEqual([
      '1 scenario still had bus messages on their way 500 ms after its last step: the report may not show all of its effects (a).',
      '2 scenarios ran without observing the push channel (a, b). The connection was refused (401). A check on the channel or a message sent on it fails in such a scenario, and its other steps run as usual.',
    ]);
  });

  it('names three scenarios at most, and counts them all', () => {
    expect(saidOf(...['a', 'b', 'c', 'd'].map((scenario) => ({ scenario, unobserved: [late] })))[0]).toMatch(/^4 scenarios .*\(a, b, c, …\)\.$/);
  });

  it('counts the views built too late, not the scenarios they were late for', () => {
    const view: Unobserved = { reason: 'viewBuiltLate', system: 'db:late' };

    expect(saidOf({ scenario: 'a', unobserved: [view] }, { scenario: 'b', unobserved: [view] })).toEqual(['1 view was built once the run had started, so it was neither reset nor subscribed: build it when its module loads (db:late).']);
  });

  it('names once the bus that could not tell what was on its way, however many scenarios waited for it', () => {
    const untold: Unobserved = { reason: 'busUnverified', system: 'alerts' };

    expect(saidOf({ scenario: 'a', unobserved: [untold] }, { scenario: 'b', unobserved: [untold] })).toEqual(['The bus alerts could not tell whether messages were still on their way, because its engine does not know or the bus did not answer. A late message may be missing, or counted in the next scenario.']);
  });

  it('is read in a model by the names its scenarios ran under', () => {
    expect(unobservedIn({ byScenario: { 'orders/cancel.feature:3|Cancel an order': { unobserved: [late] }, 'orders/cancel.feature:9|Refund': {} } })).toMatchObject([{ scenario: 'Cancel an order', unobserved: [late] }]);
    expect(unobservedIn(undefined)).toEqual([]);
  });

  it('counts a scenario once, played on several stacks and in several ways, the stack of reference saying why', () => {
    const key = 'orders/cancel.feature:3|Cancel an order';
    const onReference = { unobserved: [refused('Refused by the reference (401).')] };
    const elsewhere = { unobserved: [refused('Refused by rabbit (503).')] };

    const [notice] = unobservedNoticesOf(unobservedIn({ byScenario: { [`${key} · on rabbit`]: elsewhere, [`${key} · via the menu · on rabbit`]: elsewhere, [key]: onReference, [`${key} · via the menu`]: onReference }, matrix: { stacks: ['kafka', 'rabbit'] } }));

    expect(en(notice!.text.key, notice!.text.params)).toMatch(/^1 scenario ran without observing the push channel \(Cancel an order\)\. Refused by the reference \(401\)\./);
  });

  it('counts apart two scenarios of one name, and the console counts as the report', () => {
    const logged = [3, 9].map((line) => ({ feature: 'orders/cancel.feature', line, scenario: 'Cancel an order', unobserved: [late] }));

    expect(unobservedNoticesOf(unobservedOfRun(logged))[0]!.text.params).toMatchObject({ count: 2 });
    expect(unobservedNoticesOf(unobservedOfRun([logged[0]!, { ...logged[0]!, scenario: 'Cancel an order · via the menu' }]))[0]!.text.params).toMatchObject({ count: 1, scenarios: 'Cancel an order' });
  });

  it('takes no scenario for the run of another stack because its name reads alike', () => {
    const key = 'shop/buy.feature:3|Buy a book · on sale';
    const byScenario = { [key]: { unobserved: [late] }, [`${key} · on rabbit`]: { unobserved: [late] } };

    expect(unobservedNoticesOf(unobservedIn({ byScenario, matrix: { stacks: ['kafka', 'rabbit'] } }))[0]!.text.params).toMatchObject({ count: 1, scenarios: 'Buy a book · on sale' });
  });
});
