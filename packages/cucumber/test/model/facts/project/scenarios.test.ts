import { describe, expect, it } from 'vitest';
import { scenarioKey } from '../../../../src/vocabulary/scenario-identity';
import type { ScenarioModel } from '../../../../src/model/scenario-model';
import { actorSetting } from '../../actor-setting';
import { buildScenarios } from '../../../../src/model/facts/project/scenarios';

function model(over: Partial<ScenarioModel> & Pick<ScenarioModel, 'feature' | 'scenario' | 'line'>): ScenarioModel {
  return {
    actors: [],
    actions: [],
    outcomes: [],
    entities: [],
    actorSettings: [],
    resourceScope: [],
    resourceScopeExplicit: false,
    writes: [],
    dependencies: [],
    ...over,
    key: over.key ?? scenarioKey(over.feature, over.line, over.scenario),
  };
}

const domainOf = (feature: string): string => feature.split('/')[0] ?? '—';

describe('buildScenarios', () => {
  it('carries the model fields', () => {
    const [entry] = buildScenarios(
      [model({ feature: 'shipping/a.feature', scenario: 'Un scénario', line: 3, actions: ['Faire X'] })],
      domainOf,
    );

    expect(entry).toMatchObject({
      scenario: 'Un scénario',
      domain: 'shipping',
      actions: ['Faire X'],
    });
  });

  it('leaves to the model file the pattern each step plays, which no page reads', () => {
    const [entry] = buildScenarios([model({ feature: 'shipping/a.feature', scenario: 'Ships', line: 3, gherkin: [{ text: 'the parcel p1 leaves', role: 'action', semantic: true, pattern: 'the parcel {word} leaves' }] })], domainOf);

    expect(entry!.gherkin).toEqual([{ text: 'the parcel p1 leaves', role: 'action', semantic: true }]);
  });

  it('keeps, by actor, the roles a scenario set on purpose, and leaves out an actor under their default roles', () => {
    const [entry] = buildScenarios(
      [
        model({
          feature: 'stock/restock.feature',
          scenario: 'The warehouse restocks beside a service',
          line: 4,
          actors: ['internal service', 'warehouse operator'],
          actorSettings: [actorSetting('internal service', { roles: ['reserve'], rolesExplicit: true }), actorSetting('warehouse operator', { roles: ['restock'] })],
        }),
      ],
      domainOf,
    );

    expect(entry?.rolesByActor).toEqual({ 'internal service': ['reserve'] });
  });

  it('names no role for a scenario whose actors all keep their default roles', () => {
    const [entry] = buildScenarios(
      [model({ feature: 'stock/restock.feature', scenario: 'The warehouse restocks', line: 4, actors: ['warehouse operator'], actorSettings: [actorSetting('warehouse operator', { roles: ['restock'] })] })],
      domainOf,
    );

    expect(entry).not.toHaveProperty('rolesByActor');
  });

  it('says the trigger it plays of each use case several routes serve, and the way of doing that plays it', () => {
    const [entry] = buildScenarios(
      [
        model({
          feature: 'ordering/place-order.feature',
          scenario: 'The order is confirmed',
          line: 14,
          actions: ['Place an order'],
          triggerChoices: [
            { action: 'Place an order', trigger: 'current' },
            { action: 'Place an order', trigger: 'legacy', way: 'the legacy route' },
          ],
        }),
      ],
      domainOf,
    );

    expect(entry?.triggerChoices).toEqual([
      { action: 'Place an order', trigger: 'current' },
      { action: 'Place an order', trigger: 'legacy', way: 'the legacy route' },
    ]);
  });

  // Feeds the « show the nominal » default and the selector badge of the cross-service zoom.
  it('classifies an event scenario by its case, and leaves the others without a case', () => {
    const received = { text: 'E is received', role: 'action' as const, semantic: true, operation: 'MessageReceived' as const };
    const emitted = { text: 'X is emitted', role: 'outcome' as const, semantic: true, systems: [{ key: 'kafka:out', family: 'event', reading: 'change' as const }] };
    const [nominal, unclassed, plain] = buildScenarios(
      [
        model({
          feature: 'f.feature',
          scenario: 'Nominal',
          line: 1,
          events: ['E'],
          writes: [{ system: 'kafka:out', label: 'X emitted', family: 'event', icon: '' }],
          gherkin: [received, emitted],
        }),
        model({ feature: 'f.feature', scenario: 'No Then', line: 2, events: ['E'], gherkin: [received] }),
        model({ feature: 'f.feature', scenario: 'HTTP', line: 3, actions: ['Faire X'] }),
      ],
      domainOf,
    );

    expect(nominal?.case).toBe('nominal');
    expect(unclassed?.case).toBeUndefined();
    expect(plain?.case).toBeUndefined();
  });

  it('carries the inputs (dependencies) and outputs (effects) of the use case', () => {
    const [entry] = buildScenarios(
      [
        model({
          feature: 'f.feature',
          scenario: 'S',
          line: 3,
          dependencies: [
            { name: 'me', system: 'customers', failing: false },
            { name: 'list', system: 'customers', failing: false },
            // Stubbed only to capture the mail — it is an output, not an input.
            { name: 'outbox', system: 'mail:outbox', failing: false },
          ],
          writes: [{ system: 'mail:outbox', label: 'report sent', family: 'mail', icon: '' }],
        }),
      ],
      domainOf,
    );

    // Without a resolved description an op stays its key; without a family it falls back on « partner ».
    expect(entry?.inputs).toEqual([{ system: 'customers', family: 'partner', ops: ['me', 'list'], failing: false }]);
    expect(entry?.effects).toEqual([{ system: 'mail:outbox', family: 'mail', label: 'report sent' }]);
  });

  it('marks an input as failing as soon as one of its operations is played failing', () => {
    const [entry] = buildScenarios(
      [
        model({
          feature: 'f.feature',
          scenario: 'S',
          line: 3,
          dependencies: [
            { name: 'readOrder', system: 'customers', failing: false },
            { name: 'mailbox', system: 'mail:outbox', failing: true },
          ],
        }),
      ],
      domainOf,
    );

    expect(entry?.inputs).toEqual([
      { system: 'customers', family: 'partner', ops: ['readOrder'], failing: false },
      { system: 'mail:outbox', family: 'partner', ops: ['mailbox'], failing: true, downOps: ['mailbox'], preparedOps: [] },
    ]);
  });

  it('tells for each operation whether it reads or writes, and the tables a preparation fills', () => {
    const [entry] = buildScenarios(
      [
        model({
          feature: 'f.feature',
          scenario: 'S',
          line: 3,
          dependencies: [
            { name: 'customers.readOrder', system: 'customers', failing: false, description: 'Read an order', kind: 'query' },
            { name: 'customers.grant', system: 'customers', failing: false, description: 'Grant an access', kind: 'command' },
            { name: 'shippingDb', system: 'db:shipping', failing: false, family: 'database', tables: ['shipment', 'inbox'] },
          ],
        }),
      ],
      domainOf,
    );

    expect(entry?.inputs).toEqual([
      { system: 'customers', family: 'partner', ops: ['Read an order', 'Grant an access'], failing: false, kinds: { 'Read an order': 'query', 'Grant an access': 'command' } },
      { system: 'db:shipping', family: 'database', ops: ['shippingDb'], failing: false, tables: ['shipment', 'inbox'] },
    ]);
  });

  it('keeps for each operation the key a run names it with, and which of them the scenario puts down', () => {
    const [entry] = buildScenarios(
      [
        model({
          feature: 'f.feature',
          scenario: 'S',
          line: 3,
          dependencies: [
            { name: 'orders.orderById', system: 'orders', key: 'orders:orderById', failing: false, description: 'Read an order', kind: 'query' },
            { name: 'orders.cancelOrder', system: 'orders', key: 'orders:cancelOrder', failing: true, description: 'Cancel an order', kind: 'command', role: 'read-written' },
          ],
        }),
      ],
      domainOf,
    );

    expect(entry?.inputs[0]).toMatchObject({ keys: { 'Read an order': 'orders:orderById', 'Cancel an order': 'orders:cancelOrder' }, downOps: ['Cancel an order'] });
  });

  // The outage names no operation: the read the scenario mocks beside it is down with the rest.
  it('puts down every operation an input keeps of a system put down whole, though that system is only written to', () => {
    const [entry] = buildScenarios(
      [
        model({
          feature: 'f.feature',
          scenario: 'S',
          line: 3,
          writes: [{ system: 'orders', label: 'Cancel an order', family: 'partner', icon: '' }],
          dependencies: [
            { name: 'orders', system: 'orders', failing: true },
            { name: 'orders.orderById', system: 'orders', key: 'orders:orderById', failing: false, description: 'Read an order', kind: 'query', role: 'read' },
          ],
        }),
      ],
      domainOf,
    );

    expect(entry?.inputs).toMatchObject([{ system: 'orders', ops: ['Read an order'], downOps: ['Read an order'], preparedOps: ['Read an order'] }]);
  });

  const preparedAmong = (...dependencies: Parameters<typeof model>[0]['dependencies'] & object) =>
    buildScenarios([model({ feature: 'f.feature', scenario: 'S', line: 3, dependencies })], domainOf)[0]?.inputs[0]?.preparedOps;
  const labelDown = { name: 'carrier.createLabel', system: 'carrier', key: 'carrier:createLabel', failing: true, kind: 'command', role: 'read-written' } as const;

  it('does not take the system a failure step names for something prepared', () => {
    expect(preparedAmong({ name: 'carrier', system: 'carrier', failing: false }, labelDown)).toEqual([]);
  });

  it('keeps an operation no declaration qualifies, mocked beside one put down', () => {
    expect(preparedAmong({ name: 'carrier.findParcel', system: 'carrier', failing: false }, labelDown)).toEqual(['carrier.findParcel']);
  });

  it('does not take a call no mock answered for something prepared', () => {
    const unmocked = { name: 'carrier.findParcel', system: 'carrier', key: 'carrier:findParcel', failing: false, kind: 'query', role: 'read', unmocked: true } as const;

    expect(preparedAmong(unmocked, labelDown)).toEqual([]);
  });

  it('does not take a command only written to for something prepared', () => {
    const written = { name: 'carrier.cancelLabel', system: 'carrier', key: 'carrier:cancelLabel', failing: false, kind: 'command', role: 'written' } as const;

    expect(preparedAmong(written, labelDown)).toEqual([]);
  });

  it('keeps what filled a table of a database then put down whole', () => {
    expect(preparedAmong({ name: 'shippingDb', system: 'db:shipping', failing: true, tables: ['shipment'] })).toEqual(['shippingDb']);
  });

  it('tells nothing apart where nothing is put down', () => {
    expect(preparedAmong({ name: 'carrier', system: 'carrier', failing: false })).toBeUndefined();
  });

  it('keeps in input what a system written to answers, and leaves out what is only written to it', () => {
    const [entry] = buildScenarios(
      [
        model({
          feature: 'f.feature',
          scenario: 'S',
          line: 3,
          writes: [{ system: 'customers', label: 'Grant an access', family: 'partner', icon: '' }],
          dependencies: [
            { name: 'customers.readOrder', system: 'customers', failing: false, description: 'Read an order', kind: 'query', role: 'read' },
            { name: 'customers.grant', system: 'customers', failing: false, description: 'Grant an access', kind: 'command', role: 'written' },
            { name: 'stock.reserve', system: 'stock', failing: false, description: 'Reserve', kind: 'command', role: 'read-written' },
          ],
        }),
      ],
      domainOf,
    );

    expect(entry?.inputs).toEqual([
      { system: 'customers', family: 'partner', ops: ['Read an order'], failing: false, kinds: { 'Read an order': 'query' } },
      { system: 'stock', family: 'partner', ops: ['Reserve'], failing: false, kinds: { Reserve: 'command' } },
    ]);
  });

  it('names a system the scenario puts down though the use case only writes to it', () => {
    const [entry] = buildScenarios(
      [
        model({
          feature: 'f.feature',
          scenario: 'S',
          line: 3,
          dependencies: [
            { name: 'customers.readOrder', system: 'customers', failing: false, role: 'read' },
            { name: 'mailbox', system: 'mail:outbox', family: 'mail', failing: true, role: 'written' },
          ],
        }),
      ],
      domainOf,
    );

    expect(entry?.inputs.map((input) => input.system)).toEqual(['customers']);
    expect(entry?.failures).toEqual([{ system: 'mail:outbox', family: 'mail' }]);
  });

  it('leaves out of the inputs a query no mock answered, no step of the scenario having written it', () => {
    const [entry] = buildScenarios(
      [model({ feature: 'f.feature', scenario: 'S', line: 3, dependencies: [{ name: 'catalog.readProduct', system: 'catalog:products', failing: false, role: 'read', unmocked: true }] })],
      domainOf,
    );

    expect(entry?.inputs).toEqual([]);
  });

  it('names no failure for a scenario that puts nothing down', () => {
    const [entry] = buildScenarios(
      [model({ feature: 'f.feature', scenario: 'S', line: 3, dependencies: [{ name: 'mailbox', system: 'mail:outbox', family: 'mail', failing: false, role: 'written' }] })],
      domainOf,
    );

    expect(entry?.failures).toEqual([]);
  });

  it('carries the count of semantic steps, for the "to polish" hint', () => {
    const [entry] = buildScenarios(
      [model({ feature: 'f.feature', scenario: 'S', line: 3, steps: 6, semanticSteps: 2 })],
      domainOf,
    );

    expect(entry).toMatchObject({ steps: 6, semanticSteps: 2 });
  });

  it('carries the scenario steps for the Gherkin view', () => {
    const gherkin = [
      { text: 'a customer calls the API', role: 'action', semantic: true },
      { text: 'the response is 200', role: 'outcome', semantic: false },
    ];
    const [entry] = buildScenarios([model({ feature: 'f.feature', scenario: 'S', line: 3, gherkin })], domainOf);

    expect(entry?.gherkin).toEqual(gherkin);
  });
});
