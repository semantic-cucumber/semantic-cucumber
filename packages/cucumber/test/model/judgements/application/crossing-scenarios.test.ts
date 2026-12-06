import { describe, expect, it } from 'vitest';
import { exchangesOf } from '../../../../src/model/judgements/application/application-exchanges';
import { mapColumnsOf } from '../../../../src/report/pages/application/map/drawing/exchange-geometry';
import { callScenariosOf, compactChain, crossingChainsOf, type ChainBranch, type CrossingService, type ScenarioGlimpse } from '../../../../src/model/judgements/application/crossing-scenarios';

const scenario = (name: string, line: number, events: { receives?: string[]; emits?: string[]; actors?: string[] } = {}): ScenarioGlimpse => ({
  scenario: name,
  key: `${name}.feature:${line}|${name}`,
  feature: `features/${name}.feature`,
  line,
  ...(events.receives !== undefined ? { events: events.receives } : {}),
  ...(events.emits !== undefined ? { emittedEvents: events.emits } : {}),
  ...(events.actors !== undefined ? { startedBy: { actors: events.actors } } : {}),
});
const service = (name: string, scenarios: ScenarioGlimpse[], failed: string[] = [], actorKinds: Record<string, string> = {}): CrossingService => ({
  name,
  scenarios,
  actorKinds,
  statusOf: (key) => (failed.some((name) => key.startsWith(`${name}.`)) ? 'failed' : 'passed'),
});
const chains = (services: CrossingService[]) => {
  const exchanges = exchangesOf(
    services.map(({ name, scenarios }) => ({
      name,
      events: {
        name,
        emitted: scenarios.flatMap((entry) => entry.emittedEvents ?? []),
        received: [...new Set(scenarios.flatMap((entry) => entry.events ?? []))].map((id) => ({ id, scenarios: 1 })),
      },
    })),
  );
  return crossingChainsOf(services, exchanges, mapColumnsOf(exchanges));
};

const application = [
  service('front', [scenario('show', 15, { receives: ['stockPushed'] })]),
  service('api', [scenario('react', 10, { receives: ['StockReplenished'], emits: ['stockPushed'] }), scenario('ignore', 27, { receives: ['StockReplenished'] })]),
  service('products', [scenario('publish', 3, { emits: ['StockReplenished'] }), scenario('republish', 8, { emits: ['StockReplenished'] }), scenario('count', 9)], ['republish']),
];

describe('the chains that cross an application', () => {
  it('lists a chain once, by the scenarios where it starts, the whole route and its events said', () => {
    expect(chains(application)).toEqual([
      {
        eventId: 'StockReplenished',
        route: ['products', 'api', 'front'],
        events: ['StockReplenished', 'stockPushed'],
        hops: [
          { fromService: 'products', toService: 'api', eventId: 'StockReplenished' },
          { fromService: 'api', toService: 'front', eventId: 'stockPushed' },
        ],
        tree: [{ hop: 0, onward: [{ hop: 1, onward: [] }] }],
        shape: { service: 'products', onward: [{ service: 'api', onward: [{ service: 'front', onward: [] }] }] },
        loose: false,
        scenarios: [
          { service: 'products', address: 'features/publish.feature:3', title: 'publish', status: 'passed' },
          { service: 'products', address: 'features/republish.feature:8', title: 'republish', status: 'failed' },
        ],
      },
    ]);
  });

  it('keeps which arrow leads to which: a service passes on only what its scenarios relay', () => {
    const [found] = chains([
      service('products', [scenario('sync', 3, { emits: ['StockReplenished'] })]),
      service('notifications', [scenario('raise', 7, { receives: ['StockReplenished'], emits: ['StockAlertRaised'] })]),
      service('api', [scenario('push', 12, { receives: ['StockReplenished'], emits: ['stockPushed'] }), scenario('record', 20, { receives: ['StockAlertRaised'] })]),
      service('front', [scenario('toast', 4, { receives: ['stockPushed'] })]),
    ]);
    const hop = (index: number) => `${found!.hops[index]!.fromService} → ${found!.hops[index]!.toService}`;
    const written = (branches: readonly { hop: number; onward: readonly unknown[] }[]): string[] =>
      branches.map((branch) => `${hop(branch.hop)} [${written(branch.onward as typeof branches).join(', ')}]`);

    expect(written(found!.tree)).toEqual(['products → notifications [notifications → api []]', 'products → api [api → front []]']);
  });

  it('leaves out a scenario fed by another service: the Box of the chain it is on already shows it', () => {
    expect(chains(application).flatMap((chain) => chain.scenarios.map((entry) => entry.title))).not.toContain('react');
  });

  it('keeps every scenario that emits an event nobody receives, in no chain', () => {
    const found = chains([service('api', [scenario('delete', 18, { emits: ['OrderDeleted'] }), scenario('react', 10, { receives: ['StockReplenished'], emits: ['OrderDeleted'] })]), service('products', [scenario('publish', 3, { emits: ['StockReplenished'] })])]);

    expect(found.map(({ eventId, loose, scenarios }) => [eventId, loose, scenarios.map((entry) => entry.title)])).toEqual([
      ['StockReplenished', false, ['publish']],
      ['OrderDeleted', true, ['delete', 'react']],
    ]);
  });

  it('names every service an event reaches, and follows the chain past them', () => {
    const found = chains([
      service('products', [scenario('publish', 3, { emits: ['StockReplenished'] })]),
      service('api', [scenario('react', 10, { receives: ['StockReplenished'], emits: ['stockPushed'] })]),
      service('notifications', [scenario('raise', 4, { receives: ['StockReplenished'] })]),
      service('front', [scenario('show', 15, { receives: ['stockPushed'] })]),
    ]);

    expect(found[0]?.route).toEqual(['products', 'api', 'front', 'notifications']);
  });

  // OrderConfirmed, received by shipping and by notifications, was listed « IN → SH → NO ».
  it('keeps a broadcast a tree: each receiver reached from the emitter, none from another', () => {
    const found = chains([
      service('products', [scenario('publish', 3, { emits: ['StockReplenished'] })]),
      service('api', [scenario('react', 10, { receives: ['StockReplenished'], emits: ['stockPushed'] })]),
      service('notifications', [scenario('raise', 4, { receives: ['StockReplenished'] })]),
      service('front', [scenario('show', 15, { receives: ['stockPushed'] })]),
    ]);

    expect(compactChain(found[0]!.shape, (name) => name)).toBe('products → {api → front, notifications}');
  });

  it('stops a chain at a service whose scenario receiving its event emits nothing, whatever its other scenarios emit', () => {
    const found = chains([
      service('customers', [scenario('delete', 12, { emits: ['CustomerDeleted'] })]),
      service('notifications', [scenario('told', 5, { receives: ['CustomerDeleted'] }), scenario('live', 9, { receives: ['OrderShipped'], emits: ['orderShipped'] })]),
      service('shipping', [scenario('hand-over', 11, { emits: ['OrderShipped'] })]),
      service('storefront', [scenario('toast', 7, { receives: ['orderShipped'] })]),
    ]);

    expect(found.find((chain) => chain.eventId === 'CustomerDeleted')).toMatchObject({ route: ['customers', 'notifications'], events: ['CustomerDeleted'] });
  });

  it('names the actor a starting scenario plays, with its kind, and none for a scenario no actor plays', () => {
    const found = chains([
      service('shipping', [scenario('deliver', 10, { emits: ['OrderDelivered'], actors: ['carrier'] }), scenario('replay', 20, { emits: ['OrderDelivered'] })], [], { carrier: 'webhook' }),
      service('notifications', [scenario('tell', 5, { receives: ['OrderDelivered'] })]),
    ]);

    expect(found[0]?.scenarios.map((entry) => entry.actor)).toEqual([{ name: 'carrier', kind: 'webhook' }, undefined]);
  });

  it('names the event that starts a scenario no actor plays, from outside the map, and nothing for a When it cannot read', () => {
    const found = chains([
      service('inventory', [scenario('restock', 10, { receives: ['SupplierDelivered'], emits: ['StockReplenished'] }), scenario('legacy', 20, { emits: ['StockReplenished'] })]),
      service('notifications', [scenario('tell', 5, { receives: ['StockReplenished'] })]),
    ]);

    expect(found[0]?.scenarios.map((entry) => entry.received)).toEqual([{ event: 'SupplierDelivered', outside: true }, undefined]);
    expect(found[0]?.scenarios[0]).not.toHaveProperty('actor');
  });

  it('says a scenario of a front started by an event is started by a push: a front receives no other way', () => {
    const services = [
      service('storefront', [scenario('relay', 4, { receives: ['CartExpired'], emits: ['CartReleased'] })]),
      service('inventory', [scenario('release', 9, { receives: ['CartReleased'] })]),
    ];
    const exchanges = exchangesOf([
      { name: 'storefront', events: { name: 'storefront', emitted: ['CartReleased'], received: [{ id: 'CartExpired', scenarios: 1 }] }, http: { expected: [], served: [], front: true } },
      { name: 'inventory', events: { name: 'inventory', emitted: [], received: [{ id: 'CartReleased', scenarios: 1 }] } },
    ]);

    expect(crossingChainsOf(services, exchanges, mapColumnsOf(exchanges))[0]?.scenarios[0]?.received).toEqual({ event: 'CartExpired', outside: true, push: true });
  });

  it('says an event sent by a service of the map is no outside trigger, for a scenario behind an HTTP arrow', () => {
    const api = service('api', [scenario('react', 10, { receives: ['StockReplenished'] })]);
    const edges = [{ fromService: 'products', toService: 'api', eventId: 'StockReplenished', toScenarios: 1 }];
    const calls = [{ fromService: 'api', routes: [{ system: 'catalog', method: 'GET', path: '/products', calls: { count: 1, scenarios: ['react.feature:10|react'] } }] }];

    expect(callScenariosOf([api], calls, edges)[0]?.[0]?.received).toEqual({ event: 'StockReplenished', outside: false });
  });

  it('starts the chains from the left of the map, what comes first upstream first', () => {
    const found = chains([
      service('api', [scenario('create', 2, { emits: ['OrderCreated'] }), scenario('react', 10, { receives: ['StockReplenished'] })]),
      service('mail', [scenario('welcome', 5, { receives: ['OrderCreated'] })]),
      service('products', [scenario('publish', 3, { emits: ['StockReplenished'] })]),
    ]);

    expect(found.map((chain) => chain.eventId)).toEqual(['StockReplenished', 'OrderCreated']);
  });
});

describe('a chain on one line', () => {
  const leaf = (service: string): ChainBranch => ({ service, onward: [] });
  const line = (branch: ChainBranch) => compactChain(branch, (name) => name.toUpperCase());

  it('reads a sequence as a sequence', () => {
    expect(line({ service: 'a', onward: [{ service: 'b', onward: [leaf('c')] }] })).toBe('A → B → C');
  });

  it('gathers a broadcast in braces, each branch a chain of its own', () => {
    expect(line({ service: 'a', onward: [leaf('b'), { service: 'c', onward: [leaf('d')] }] })).toBe('A → {B, C → D}');
  });

  it('nests a broadcast further down', () => {
    expect(line({ service: 'a', onward: [leaf('b'), { service: 'c', onward: [leaf('d'), leaf('e')] }] })).toBe('A → {B, C → {D, E}}');
  });

  it('says a chain that loops back', () => {
    expect(line({ service: 'a', onward: [{ service: 'b', onward: [{ service: 'a', onward: [], cycle: true }] }] })).toBe('A → B → A ↺');
  });

  it('is the emitter alone when nobody receives the event', () => {
    expect(line(leaf('a'))).toBe('A');
  });
});

describe('the scenarios behind an HTTP arrow of the Box view', () => {
  const scenario = (key: string, line: number) => ({ scenario: `Scenario ${line}`, key, feature: 'features/read.feature', line });
  const caller = { name: 'orders', scenarios: [scenario('k1', 3), scenario('k2', 9), scenario('k3', 15)], statusOf: (key: string) => (key === 'k2' ? 'failed' : 'passed') };
  const route = (scenarios: string[]) => ({ system: 'catalog', method: 'GET', path: '/products/:sku', calls: { count: scenarios.length, scenarios } });

  it('are the scenarios of its caller that made its calls, in their suite\'s order, each with the routes it called', () => {
    expect(callScenariosOf([caller], [{ fromService: 'orders', routes: [route(['k3', 'k1'])] }])).toEqual([
      [
        { service: 'orders', address: 'features/read.feature:3', title: 'Scenario 3', status: 'passed', routes: ['GET /products/:sku'] },
        { service: 'orders', address: 'features/read.feature:15', title: 'Scenario 15', status: 'passed', routes: ['GET /products/:sku'] },
      ],
    ]);
  });

  it('are none before a run, or for a caller the application does not serve', () => {
    expect(callScenariosOf([caller], [{ fromService: 'orders', routes: [{ ...route([]), calls: undefined }] }, { fromService: 'elsewhere', routes: [route(['k1'])] }])).toEqual([[], []]);
  });
});
