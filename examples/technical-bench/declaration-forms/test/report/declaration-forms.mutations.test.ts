import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { systemsInputOf } from '../../../../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/systems/system-view';
import { runKeyOf } from '../../../../../packages/cucumber/src/vocabulary/scenario-identity';
import { reportMutations } from '../../../../../tools/report-mutations/report-suite';

const shop = reportMutations('examples/technical-bench/declaration-forms');

const CHECKED_ON = [
  ['a system whose variable is annotated', 'db:gift-cards'],
  ['a system kept in an object', 'db:vouchers'],
  ['a system built by a function', 'db:reviews'],
  ['a subclass of a declared view', 'db:returns'],
  ['a name held by a constant', 'db:coupons'],
  ['a variable name two files share', 'db:refunds'],
  ['a system imported under another name', 'db:wishlists'],
  ['a system reached through an alias', 'db:stock-holds'],
  ['a system exported by default', 'db:ratings'],
  ['a table kept in a variable', 'db:shelf'],
  ['a table reached by brackets', 'db:shelf'],
  ['tables read together under a name', 'db:shelf'],
  ['a slice derived from a table', 'db:shelf'],
  ['a variable name two files share, the other file', 'db:invoices'],
];

beforeAll(() => shop.play(), 10 * 60_000);
afterAll(() => shop.cleanUp());

function scenariosOf(system: string, figure: 'failingKeys' | 'verifiedKeys'): string[] {
  const names = new Map(shop.report.scenariosWithOneAct.map((scenario) => [runKeyOf(scenario), scenario.scenario]));
  const keys = systemsInputOf(shop.report).entries.find((entry) => entry.name === system)?.[figure] ?? [];
  return keys.map((key) => names.get(key) ?? key);
}

describe('a system however the project wrote it', () => {
  it('has one card under its own name, and nothing else has one', () => {
    expect(systemsInputOf(shop.report).entries.map((entry) => entry.name).sort()).toEqual([
      'courier',
      'db:coupons',
      'db:gift-cards',
      'db:invoices',
      'db:ratings',
      'db:refunds',
      'db:returns',
      'db:reviews',
      'db:shelf',
      'db:stock-holds',
      'db:vouchers',
      'db:wishlists',
      'mail:invoices',
      'mail:refunds',
    ]);
  });

  it.each(CHECKED_ON)('counts the check read on %s on the card of %s', (way, system) => {
    expect(scenariosOf(system, 'verifiedKeys')).toContain(`An order is checked on ${way}`);
  });

  it('counts the check read on an operation taken out of its API on the card of the API', () => {
    expect(scenariosOf('courier', 'verifiedKeys')).toContain('An order is checked on an operation taken out of its API');
  });

  it('keeps apart, in the scenario, two systems whose variables share a name', () => {
    const played = shop.report.scenarios.find((scenario) => scenario.scenario === 'An order is placed while two mailboxes under one variable name are down');

    expect(played?.gherkin?.flatMap(({ systems = [] }) => systems.map(({ key }) => key.split(':').slice(0, 2).join(':')))).toEqual(['mail:refunds', 'mail:invoices', 'mail:refunds', 'mail:invoices']);
    expect(played?.failures?.map(({ system }) => system).sort()).toEqual(['mail:invoices', 'mail:refunds']);
  });

  it('counts a failure posed on an API reached through an alias', () => {
    expect(scenariosOf('courier', 'failingKeys')).toContain('An order is refused while an API reached through an alias is down');
  });
});
