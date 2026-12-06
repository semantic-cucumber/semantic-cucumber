import { describe, expect, it } from 'vitest';

import { isFailureOwed, isFailureTested, isOutageOwed, missedOutagesOf, systemsDownAmong, systemsShownDown, withOutagesMet } from '../../../src/model/dependencies/dependency-outage';
import type { ScenarioModel } from '../../../src/model/scenario-model';

describe('the dependencies whose failure a suite owes a test', () => {
  it('are the systems outside the service: a partner, a mail provider', () => {
    expect(isFailureOwed('partner')).toBe(true);
    expect(isFailureOwed('mail')).toBe(true);
  });

  it('take a dependency of unknown family for a partner', () => {
    expect(isFailureOwed(undefined)).toBe(true);
  });

  it('leave out the service’s own database, cache and bus', () => {
    expect(isFailureOwed('database')).toBe(false);
    expect(isFailureOwed('cache')).toBe(false);
    expect(isFailureOwed('event')).toBe(false);
  });

  it('leave out the service’s push channel, which nothing can put down', () => {
    expect(isFailureOwed('push')).toBe(false);
  });

  it('leave out a partner whose outage is only suggested, the use case not surely the one that read it', () => {
    expect(isOutageOwed({ family: 'partner' })).toBe(true);
    expect(isOutageOwed({ family: 'partner', failureSuggested: true })).toBe(false);
    expect(isOutageOwed({ family: 'database' })).toBe(false);
  });
});

describe('the systems a scenario puts down', () => {
  it('are named once each, with the family of the dependency put down', () => {
    const down = systemsDownAmong([
      { system: 'carrier:labels', family: 'partner', failing: true },
      { system: 'carrier:labels', family: 'partner', failing: true },
      { system: 'mail:outbox', family: 'mail', failing: true },
      { system: 'db:shipping', family: 'database', failing: false },
    ]);

    expect(down).toEqual([
      { system: 'carrier:labels', family: 'partner' },
      { system: 'mail:outbox', family: 'mail' },
    ]);
  });

  it('take a dependency of unknown family for a partner', () => {
    expect(systemsDownAmong([{ system: 'stock', failing: true }])).toEqual([{ system: 'stock', family: 'partner' }]);
  });

  it('say whether the act met each, met as soon as one of its operations was, missed before unverified (d27)', () => {
    const down = systemsDownAmong([
      { system: 'inventory:reservations', failing: true, outage: 'missed' },
      { system: 'inventory:reservations', failing: true, outage: 'met' },
      { system: 'catalog:products', failing: true, outage: 'unverified' },
      { system: 'catalog:products', failing: true, outage: 'missed' },
      { system: 'payments:refunds', failing: true, outage: 'unverified' },
    ]);

    expect(down.map((system) => [system.system, system.outage])).toEqual([
      ['inventory:reservations', 'met'],
      ['catalog:products', 'missed'],
      ['payments:refunds', 'unverified'],
    ]);
  });
});

describe('the systems a report scenario shows down', () => {
  it('are the failures the scenario names, an output put down among them', () => {
    const scenario = { inputs: [{ system: 'stock', family: 'partner', failing: false }], failures: [{ system: 'mail:outbox', family: 'mail' }] };

    expect(systemsShownDown(scenario)).toEqual([{ system: 'mail:outbox', family: 'mail' }]);
  });

  it('are its failing inputs in a model frozen before scenarios named their failures', () => {
    const scenario = {
      inputs: [
        { system: 'stock', family: 'partner', failing: true },
        { system: 'db:shipping', family: 'database', failing: false },
      ],
    };

    expect(systemsShownDown(scenario)).toEqual([{ system: 'stock', family: 'partner' }]);
  });
});

describe('a failure the run tells', () => {
  const reserveStock = { key: 'inventory:reservations:reserveStock', operation: 'reserveStock', description: 'Reserve the stock', kind: 'command' as const };
  const releaseStock = { key: 'inventory:reservations:releaseStock', operation: 'releaseStock', description: 'Release the stock', kind: 'command' as const };
  const readProduct = { key: 'catalog:products:readProduct', operation: 'readProduct', description: 'Read a product', kind: 'query' as const };
  const apis = [
    { system: 'inventory:reservations', view: 'reservations', variable: 'inventory', family: 'partner', endpoints: [reserveStock, releaseStock] },
    { system: 'catalog:products', view: 'products', variable: 'catalog', family: 'partner', endpoints: [readProduct] },
    { system: 'mail:outbox', view: 'outbox', variable: 'mailbox', family: 'mail', endpoints: [{ key: 'mail:outbox:welcome', operation: 'welcome', description: 'Send a welcome', kind: 'command' as const }] },
  ];
  const isOutbound = (system: string) => system === 'mail:outbox';
  const wholeInventoryDown = { name: 'inventory', system: 'inventory:reservations', family: 'partner', failing: true };
  const scenario = (dependencies: ScenarioModel['dependencies'], gherkin: ScenarioModel['gherkin'] = []): ScenarioModel =>
    ({ feature: 'f.feature', scenario: 's', line: 1, dependencies, gherkin }) as unknown as ScenarioModel;
  const resolve = (model: ScenarioModel, runs: Parameters<typeof withOutagesMet>[1]) => withOutagesMet(model, runs, apis, isOutbound);

  it('is tested only once a run met it', () => {
    expect(isFailureTested({ failing: true, outage: 'met' })).toBe(true);
    expect(isFailureTested({ failing: true, outage: 'missed' })).toBe(false);
    expect(isFailureTested({ failing: true, outage: 'unverified' })).toBe(false);
    expect(isFailureTested({ failing: true })).toBe(false);
    expect(isFailureTested({ failing: false, outage: 'met' })).toBe(false);
  });

  it('stays posed, unverified, without a run', () => {
    const down = { name: 'catalog.readProduct', system: 'catalog:products', failing: true, key: readProduct.key, kind: 'query' as const };

    expect(resolve(scenario([down]), []).dependencies).toEqual([{ ...down, outage: 'unverified' }]);
  });

  it('is met on an operation the run saw the act call, missed on one it saw never called', () => {
    const down = { name: 'catalog.readProduct', system: 'catalog:products', failing: true, key: readProduct.key, kind: 'query' as const };

    expect(resolve(scenario([down]), [{ consumedQueries: [{ system: readProduct.key }] }]).dependencies[0]?.outage).toBe('met');
    expect(resolve(scenario([down]), [{ uncalledStubs: [readProduct.key] }]).dependencies[0]?.outage).toBe('missed');
  });

  // A call for other params is served by another stub: the act called the operation, never the outage.
  it('is missed on an operation put down for some params, though the act called it for others', () => {
    const down = { name: 'catalog.readProduct', system: 'catalog:products', failing: true, key: readProduct.key, kind: 'query' as const };
    const run = { consumedQueries: [{ system: readProduct.key }], outages: [{ system: 'catalog:products', met: [], missed: [readProduct.key] }] };

    expect(resolve(scenario([down]), [run]).dependencies[0]?.outage).toBe('missed');
  });

  it('is missed on an operation put down alone the run says the act never met', () => {
    const down = { name: 'catalog.readProduct', system: 'catalog:products', failing: true, key: readProduct.key, kind: 'query' as const };

    expect(resolve(scenario([down]), [{ outages: [{ system: 'catalog:products', met: [], missed: [readProduct.key] }] }]).dependencies[0]?.outage).toBe('missed');
  });

  it('is missed on an operation whose whole system the run says the act never met', () => {
    const down = { name: 'catalog.readProduct', system: 'catalog:products', failing: true, key: readProduct.key, kind: 'query' as const };

    expect(resolve(scenario([down]), [{ outages: [{ system: 'catalog:products', met: [], missed: ['catalog:products'] }] }]).dependencies[0]?.outage).toBe('missed');
  });

  it('stays unverified when the run says neither, as a run stopped before the act', () => {
    const down = { name: 'catalog.readProduct', system: 'catalog:products', failing: true, key: readProduct.key, kind: 'query' as const };

    expect(resolve(scenario([down]), [{}]).dependencies[0]?.outage).toBe('unverified');
  });

  it('leaves alone a dependency the scenario does not put down', () => {
    const answered = { name: 'catalog.readProduct', system: 'catalog:products', failing: false, key: readProduct.key, kind: 'query' as const, role: 'read' as const };

    expect(resolve(scenario([answered]), [{}]).dependencies).toEqual([answered]);
  });

  it('turns a whole API down into the operations the act met, each with its role', () => {
    const resolved = resolve(scenario([wholeInventoryDown]), [{ outages: [{ system: 'inventory:reservations', met: [reserveStock.key] }] }]);

    expect(resolved.dependencies).toEqual([
      { name: 'inventory.reserveStock', system: 'inventory:reservations', family: 'partner', failing: true, key: reserveStock.key, description: 'Reserve the stock', kind: 'command', role: 'read-written', outage: 'met' },
    ]);
  });

  it('keeps a mail box down written, though the act met its sending', () => {
    const resolved = resolve(scenario([{ name: 'mailbox', system: 'mail:outbox', family: 'mail', failing: true }]), [{ outages: [{ system: 'mail:outbox', met: ['mail:outbox:welcome'] }] }]);

    expect(resolved.dependencies[0]).toMatchObject({ key: 'mail:outbox:welcome', role: 'written', outage: 'met' });
  });

  it('says a whole API down missed when the act met none of its operations, unverified when the run could not tell', () => {
    expect(resolve(scenario([wholeInventoryDown]), [{ outages: [{ system: 'inventory:reservations', met: [] }] }]).dependencies).toEqual([{ ...wholeInventoryDown, outage: 'missed' }]);
    expect(resolve(scenario([wholeInventoryDown]), [{ outages: [{ system: 'inventory:reservations', met: [], unknown: true }] }]).dependencies).toEqual([{ ...wholeInventoryDown, outage: 'unverified' }]);
    expect(resolve(scenario([wholeInventoryDown]), [{}]).dependencies).toEqual([{ ...wholeInventoryDown, outage: 'unverified' }]);
  });

  it('counts an operation met in any of its runs', () => {
    const runs = [{ outages: [{ system: 'inventory:reservations', met: [] }] }, { outages: [{ system: 'inventory:reservations', met: [reserveStock.key] }] }];

    expect(resolve(scenario([wholeInventoryDown]), runs).dependencies.map((dependency) => [dependency.key, dependency.outage])).toEqual([[reserveStock.key, 'met']]);
  });

  it('merges an operation the scenario mocked before putting its whole API down', () => {
    const answered = { name: 'inventory.reserveStock', system: 'inventory:reservations', family: 'partner', failing: false, key: reserveStock.key, kind: 'command' as const, role: 'read-written' as const };
    const resolved = resolve(scenario([answered, wholeInventoryDown]), [{ outages: [{ system: 'inventory:reservations', met: [reserveStock.key] }] }]);

    expect(resolved.dependencies).toEqual([{ ...answered, failing: true, outage: 'met' }]);
  });

  it('points the step that puts the whole API down at the operations the act met, its other steps untouched', () => {
    const putDown = { text: 'inventory is unavailable', role: 'context', semantic: true, systems: [{ key: 'inventory:reservations', family: 'partner' }] };
    const checked = { text: 'inventory is never called', role: 'outcome', semantic: true, systems: [{ key: 'inventory:reservations', family: 'partner', absent: true }] };
    const resolved = resolve(scenario([wholeInventoryDown], [putDown, checked]), [{ outages: [{ system: 'inventory:reservations', met: [reserveStock.key] }] }]);

    expect(resolved.gherkin).toEqual([{ ...putDown, systems: [{ key: reserveStock.key, family: 'partner' }] }, checked]);
  });
});

describe('the failures a run posed and never met', () => {
  it('are the systems down whole and the operations down alone it says missed, never those it could not read', () => {
    const run = {
      outages: [
        { system: 'inventory:reservations', met: [], missed: ['inventory:reservations'] },
        { system: 'catalog:products', met: ['catalog:products:readProduct'], missed: ['catalog:products:listProducts'] },
        { system: 'payments:refunds', met: [], unknown: true as const },
      ],
    };

    expect(missedOutagesOf(run)).toEqual(['inventory:reservations', 'catalog:products:listProducts']);
  });

  it('are none for a run that tells no failure', () => {
    expect(missedOutagesOf({})).toEqual([]);
  });
});
