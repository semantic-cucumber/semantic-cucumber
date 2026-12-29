import { describe, expect, it } from 'vitest';
import {
  buildSystemDetail,
  buildSystemEntries,
  filterSystemEntries,
  groupSystemEntries,
  splitSeededKey,
  systemFamiliesOf,
  verifiedSliceOf,
  type SeededReading,
  type SystemViewScenario,
  type SystemViewSource,
} from '../../../../../../../../src/report/pages/run-report/back/explorer/screens/systems/system-view';

const scenario = (key: string, parts: Partial<SystemViewScenario>): SystemViewScenario => ({
  key,
  inputs: [],
  failures: [],
  effects: [],
  absences: [],
  ...parts,
});

const database = { system: 'db:shipping', family: 'database' };
const partner = { system: 'customers:profiles', family: 'partner' };

const scenarios: SystemViewScenario[] = [
  scenario('a.feature:1|a', {
    inputs: [
      { ...database, ops: ['shippingDb'], tables: ['shipment'] },
      { ...partner, ops: ['Read an order', 'Grant an access', 'Mystery'], kinds: { 'Read an order': 'query', 'Grant an access': 'command' } },
    ],
    failures: [partner],
    stateChanges: [{ ...database, label: 'shipment.created', key: 'db:shipping.shipment.created' }],
    effects: [{ ...partner, label: 'Grant a permanent access' }],
  }),
  scenario('b.feature:1|b', {
    inputs: [{ ...partner, ops: ['Read an order'], kinds: { 'Read an order': 'query' } }],
    effects: [{ system: 'mail:outbox', family: 'mail', label: 'Send a report' }],
    absences: [{ system: 'push:client', family: 'push', label: 'no push' }],
  }),
  scenario('c.feature:1|c', {
    stateChanges: [{ system: 'db:shipping', family: 'database', label: 'inbox.created', key: 'db:shipping.inbox.created' }],
  }),
];

const seededByScenario: Record<string, SeededReading[]> = {
  'b.feature:1|b': [
    { system: 'db:order_events.source / db:order_events.source.created', systemKey: 'db:order_events.source' },
    { system: 'db:shipping.shipment / x', systemKey: 'db:shipping.audit' },
  ],
};

const source = (overrides: Partial<SystemViewSource> = {}): SystemViewSource => ({
  scenarios,
  thirdParties: [
    { name: 'customers:profiles', family: 'partner', observed: true },
    { name: 'carrier:tracking-api', family: 'partner', observed: false },
  ],
  declaredSystems: [{ name: 'db:order_events', family: 'database' }],
  seededOf: (reading) => seededByScenario[reading.key] ?? [],
  ...overrides,
});

const entryOf = (name: string, from = source()) => buildSystemEntries(from).find((entry) => entry.name === name);

describe('the systems the report lists', () => {
  it('counts the scenarios touching a database, those preparing it and those verifying it', () => {
    const entry = entryOf('db:shipping');

    expect(entry).toMatchObject({ group: 'data', family: 'database' });
    expect(entry?.scenarioKeys).toEqual(['a.feature:1|a', 'b.feature:1|b', 'c.feature:1|c']);
    expect(entry?.preparedKeys).toEqual(['a.feature:1|a', 'b.feature:1|b']);
    expect(entry?.verifiedKeys).toEqual(['a.feature:1|a', 'c.feature:1|c']);
  });

  it('ranks a browser storage with the data, as the state a front keeps', () => {
    const kept = [scenario('s|s', { inputs: [{ system: 'storage:shop', family: 'storage', ops: ['shopStorage'] }] })];

    expect(entryOf('storage:shop', source({ scenarios: kept }))).toMatchObject({ group: 'data', family: 'storage' });
  });

  it('lists a database only the run shows, from its seeded states, with the family its declaration gives', () => {
    const entry = entryOf('db:order_events');

    expect(entry).toMatchObject({ family: 'database', group: 'data', preparedKeys: ['b.feature:1|b'], verifiedKeys: [] });
  });

  it('takes the family of a seeded system from its declaration, whatever its name says', () => {
    const declared = source({
      declaredSystems: [{ name: 'orders', family: 'database' }, { name: 'db:sessions', family: 'cache' }],
      seededOf: () => [{ system: 'orders.order / orders.order.created', systemKey: 'orders.order' }, { system: 'db:sessions.cart / x', systemKey: 'db:sessions.cart' }],
    });

    expect([entryOf('orders', declared), entryOf('db:sessions', declared)]).toMatchObject([
      { family: 'database', group: 'data' },
      { family: 'cache', group: 'data' },
    ]);
  });

  it('reads a seeded state by its label when the run gave no key', () => {
    const entry = entryOf('db:audit', source({ seededOf: () => [{ system: 'db:audit.log / db:audit.log.created' }] }));

    expect(entry?.preparedKeys).toHaveLength(3);
  });

  it('names the family of a seeded system nothing declares as the Box names it', () => {
    expect(entryOf('ws:live', source({ seededOf: () => [{ system: 'ws:live.orders / x', systemKey: 'ws:live.orders' }] }))).toMatchObject({ family: 'push', group: 'messages' });
  });

  it('says a partner simulates a failure only when a scenario puts it down', () => {
    expect(entryOf('customers:profiles')).toMatchObject({ simulatesFailure: true, failingKeys: ['a.feature:1|a'], group: 'partners' });
    expect(entryOf('db:shipping')?.simulatesFailure).toBe(false);
  });

  it('says a failure simulated only once a run met it, posed and never met, or posed with no run to tell (d27)', () => {
    const downAs = (outage: 'met' | 'missed' | 'unverified', key: string) => scenario(key, { failures: [{ ...partner, outage }] });
    const entry = (...states: ('met' | 'missed' | 'unverified')[]) =>
      entryOf(partner.system, source({ scenarios: states.map((state, index) => downAs(state, `d.feature:${index}|d`)) }));

    expect(entry('missed', 'met')).toMatchObject({ failure: 'met', simulatesFailure: true });
    expect(entry('unverified', 'missed')).toMatchObject({ failure: 'missed', simulatesFailure: false });
    expect(entry('unverified')).toMatchObject({ failure: 'unverified', simulatesFailure: false });
    expect(entryOf('db:shipping')?.failure).toBeUndefined();
  });

  it('counts a write as verified, an absence too, and a prepared stub as prepared', () => {
    expect(entryOf('customers:profiles')).toMatchObject({ preparedKeys: ['a.feature:1|a', 'b.feature:1|b'], verifiedKeys: ['a.feature:1|a'] });
    expect(entryOf('push:client')).toMatchObject({ verifiedKeys: ['b.feature:1|b'], preparedKeys: [], group: 'messages' });
  });

  const mailDown = { system: 'mail:outbox', family: 'mail' };

  it('counts a system put down as down, not as prepared, whether it is read or only written to', () => {
    const down = [
      scenario('d.feature:1|d', { inputs: [{ ...partner, ops: ['Read an order'], downOps: ['Read an order'] }], failures: [partner] }),
      scenario('d.feature:2|e', { failures: [mailDown] }),
    ];

    expect([entryOf('customers:profiles', source({ scenarios: down })), entryOf('mail:outbox', source({ scenarios: down }))]).toMatchObject([
      { preparedKeys: [], failingKeys: ['d.feature:1|d'] },
      { preparedKeys: [], failingKeys: ['d.feature:2|e'] },
    ]);
  });

  it('counts both where a scenario prepares one operation and puts another down', () => {
    const both = [scenario('d.feature:1|d', { inputs: [{ ...partner, ops: ['Read an order', 'Grant an access'], downOps: ['Grant an access'], preparedOps: ['Read an order'] }], failures: [partner] })];

    expect(entryOf('customers:profiles', source({ scenarios: both }))).toMatchObject({ preparedKeys: ['d.feature:1|d'], failingKeys: ['d.feature:1|d'] });
  });

  it('keeps a third party no scenario writes to, flagged as never observed', () => {
    expect(entryOf('carrier:tracking-api')).toMatchObject({ scenarioKeys: [], neverObserved: true });
    expect(entryOf('customers:profiles')?.neverObserved).toBe(false);
  });

  it('orders the systems by the scenarios touching them, then by name', () => {
    expect(buildSystemEntries(source()).map((entry) => entry.name)).toEqual([
      'db:shipping',
      'customers:profiles',
      'db:order_events',
      'mail:outbox',
      'push:client',
      'carrier:tracking-api',
    ]);
  });
});

describe('the groups, the filters and the natures', () => {
  it('groups data, partners and messages in that order, leaving out an empty group', () => {
    const groups = groupSystemEntries(buildSystemEntries(source()));

    expect(groups.map((grouped) => grouped.group)).toEqual(['data', 'partners', 'messages']);
    expect(groups[2]?.entries.map((entry) => entry.family)).toEqual(['mail', 'push']);
    expect(groupSystemEntries(buildSystemEntries(source({ scenarios: [], thirdParties: [] })))).toEqual([]);
  });

  it('filters by free text and by nature', () => {
    const entries = buildSystemEntries(source());

    expect(filterSystemEntries(entries, { text: 'CUSTOMERS' }).map((entry) => entry.name)).toEqual(['customers:profiles']);
    expect(filterSystemEntries(entries, { family: 'database' }).map((entry) => entry.name)).toEqual(['db:shipping', 'db:order_events']);
    expect(filterSystemEntries(entries, { text: 'shipment', family: 'mail' })).toEqual([]);
    expect(filterSystemEntries(entries, {})).toHaveLength(entries.length);
  });

  it('lists the natures present once, sorted', () => {
    expect(systemFamiliesOf(buildSystemEntries(source()))).toEqual(['database', 'mail', 'partner', 'push']);
  });
});

describe('the slices of a database', () => {
  const detail = () => buildSystemDetail(entryOf('db:shipping') as never, source());

  it('lists its tables from the static reading, the run and the verified changes, each with who prepares and verifies it', () => {
    expect(detail().slices).toEqual([
      { name: 'audit', preparedBy: ['b.feature:1|b'], verifiedBy: [] },
      { name: 'inbox', preparedBy: [], verifiedBy: ['c.feature:1|c'] },
      { name: 'shipment', preparedBy: ['a.feature:1|a'], verifiedBy: ['a.feature:1|a'] },
    ]);
  });

  it('gives the tables of a database only the run knows', () => {
    const entry = entryOf('db:order_events') as never;

    expect(buildSystemDetail(entry, source()).slices).toEqual([{ name: 'source', preparedBy: ['b.feature:1|b'], verifiedBy: [] }]);
  });

  it('gives each scenario its roles', () => {
    expect(detail().scenarios).toEqual([
      { key: 'a.feature:1|a', roles: ['prepared', 'verified'] },
      { key: 'b.feature:1|b', roles: ['prepared'] },
      { key: 'c.feature:1|c', roles: ['verified'] },
    ]);
  });

  it('lists the keys of a cache the same way', () => {
    const cached = [scenario('k|k', { stateChanges: [{ system: 'cache:shop', family: 'cache', label: 'Cache', key: 'cache:shop' }] })];
    const detailOfCache = buildSystemDetail(entryOf('cache:shop', source({ scenarios: cached, seededOf: () => [{ system: 'x', systemKey: 'cache:shop.carts' }] })) as never, source({ scenarios: cached, seededOf: () => [{ system: 'x', systemKey: 'cache:shop.carts' }] }));

    expect(detailOfCache.slices).toEqual([{ name: 'carts', preparedBy: ['k|k'], verifiedBy: [] }]);
  });
});

describe('the slices of a partner', () => {
  it('splits its operations into reads, writes and the ones whose kind is unknown, effects being writes', () => {
    const { operations } = buildSystemDetail(entryOf('customers:profiles') as never, source());

    // A command still in input is one a scenario reads, here put down: read and written.
    expect(operations?.reads).toEqual([
      { name: 'Read an order', scenarioKeys: ['a.feature:1|a', 'b.feature:1|b'] },
      { name: 'Grant an access', scenarioKeys: ['a.feature:1|a'] },
    ]);
    expect(operations?.writes.map((operation) => operation.name)).toEqual(['Grant a permanent access', 'Grant an access']);
    expect(operations?.other).toEqual([{ name: 'Mystery', scenarioKeys: ['a.feature:1|a'] }]);
  });

  it('gives a non-partner no operations', () => {
    expect(buildSystemDetail(entryOf('mail:outbox') as never, source()).operations).toBeUndefined();
  });
});

describe('a system a scenario puts down', () => {
  const mailDown = scenario('d.feature:1|d', { failures: [{ system: 'mail:outbox', family: 'mail' }] });

  it('counts the scenario that puts a mail box down, though the mail box is no input', () => {
    const entry = entryOf('mail:outbox', source({ scenarios: [...scenarios, mailDown] }));

    expect(entry).toMatchObject({ simulatesFailure: true, failingKeys: ['d.feature:1|d'] });
    expect(entry?.scenarioKeys).toContain('d.feature:1|d');
  });
});

describe('the slices of a message system', () => {
  it('lists the messages scenarios verify, by label', () => {
    expect(buildSystemDetail(entryOf('mail:outbox') as never, source()).messages).toEqual([{ name: 'Send a report', scenarioKeys: ['b.feature:1|b'] }]);
  });
});

describe('reading a seeded key and a verified change', () => {
  it('splits a seeded key at the longest known system name, the first dot otherwise', () => {
    expect(splitSeededKey({ system: '', systemKey: 'db:a.b.c' }, ['db:a'])).toEqual({ system: 'db:a', slice: 'b.c' });
    expect(splitSeededKey({ system: '', systemKey: 'db:x.y' }, [])).toEqual({ system: 'db:x', slice: 'y' });
    expect(splitSeededKey({ system: '', systemKey: 'cache:only' }, [])).toEqual({ system: 'cache:only' });
  });

  it('names the table of a verified change from its key, else its label, else nothing', () => {
    const change = { system: 'db:i', family: 'database' };

    expect(verifiedSliceOf({ ...change, label: 'x', key: 'db:i.orders.created' })).toBe('orders');
    expect(verifiedSliceOf({ ...change, label: 'invoices.created' })).toBe('invoices');
    expect(verifiedSliceOf({ ...change, label: 'Cache', key: 'db:i' })).toBeUndefined();
  });
});

describe('a system whose reads a scenario checks', () => {
  const stock = { system: 'warehouse', family: 'partner' };
  const reading = (op: string, key: string) => ({ ...stock, ops: [op], keys: { [op]: key } });
  const readStock = reading('Read the stock', 'warehouse:readStock');
  const given = { semantic: true, text: 'the warehouse has stock', role: 'context' as const, systems: [{ key: 'warehouse:readStock' }] };
  const then = { semantic: true, text: 'the warehouse is asked the stock', role: 'outcome' as const, systems: [{ key: 'warehouse:readStock', reading: 'change' as const }] };
  const denied = { semantic: true, text: 'the warehouse is asked nothing', role: 'outcome' as const, systems: [{ key: 'warehouse:readStock', absent: true }] };

  const rolesIn = (parts: Partial<SystemViewScenario>): string[] => {
    const entry = buildSystemEntries(source({ scenarios: [scenario('s', parts)], seededOf: () => [], thirdParties: [] })).find((candidate) => candidate.name === 'warehouse');
    return [...((entry?.preparedKeys.length ?? 0) > 0 ? ['prepared'] : []), ...((entry?.verifiedKeys.length ?? 0) > 0 ? ['verified'] : [])];
  };

  it('counts a read only a Then names as verified, nothing having prepared it', () => {
    expect(rolesIn({ inputs: [readStock], gherkin: [then] })).toEqual(['verified']);
  });

  it('counts a read a Given puts in place as prepared', () => {
    expect(rolesIn({ inputs: [readStock], gherkin: [given] })).toEqual(['prepared']);
  });

  it('counts both when a Given prepares what a Then checks', () => {
    expect(rolesIn({ inputs: [readStock], gherkin: [given, then] })).toEqual(['prepared', 'verified']);
  });

  it('counts both when the Given and the Then name two operations of one system', () => {
    const reserve = { ...stock, ops: ['Read the stock', 'Reserve the stock'], keys: { 'Read the stock': 'warehouse:readStock', 'Reserve the stock': 'warehouse:reserveStock' } };
    const prepared = { ...given, systems: [{ key: 'warehouse:reserveStock' }] };
    expect(rolesIn({ inputs: [reserve], gherkin: [prepared, then] })).toEqual(['prepared', 'verified']);
  });

  it('does not take a denied request for a preparation', () => {
    expect(rolesIn({ inputs: [readStock], gherkin: [then, denied] })).toEqual(['verified']);
  });

  it('keeps as prepared what a Then only mocks, reading nothing', () => {
    expect(rolesIn({ inputs: [readStock], gherkin: [{ ...then, systems: [{ key: 'warehouse:readStock' }] }] })).toEqual(['prepared']);
  });

  it('keeps as prepared an input no operation names', () => {
    expect(rolesIn({ inputs: [{ ...stock, ops: ['warehouse'] }], gherkin: [then] })).toEqual(['prepared']);
  });

  it('keeps every input as prepared where the model holds no step', () => {
    expect(rolesIn({ inputs: [readStock] })).toEqual(['prepared']);
  });
});
