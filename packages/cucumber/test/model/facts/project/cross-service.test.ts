import { describe, it, expect } from 'vitest';
import {
  linkReports,
  edgesFrom,
  downstreamChains,
  relaysOf,
  emittedEventIds,
  typeFieldOf,
  reactionEffectsForScenario,
  receivedPayloadFor,
  publishedPayloadFor,
  type CrossServiceEdge,
  type LinkableService,
} from '../../../../src/model/facts/project/cross-service';

function service(
  project: string | null,
  emittedEvents: readonly string[],
  events: readonly { id: string; scenarios: number }[],
): LinkableService {
  return { project, emittedEvents, events };
}

describe('linkReports — the cross-service join on the event id', () => {
  it('links an output of one service to the input of another on the same id', () => {
    const inventory = service('inventory', ['ProductsUpdated'], []);
    const orders = service('orders', [], [{ id: 'ProductsUpdated', scenarios: 3 }]);

    expect(linkReports([inventory, orders])).toEqual([
      { eventId: 'ProductsUpdated', fromService: 'inventory', toService: 'orders', toScenarios: 3 },
    ]);
  });

  it('links nothing when no receiver declares the emitted id', () => {
    const inventory = service('inventory', ['ProductsUpdated'], []);
    const other = service('notifications', [], [{ id: 'NotificationCreated', scenarios: 2 }]);

    expect(linkReports([inventory, other])).toEqual([]);
  });

  it('emits one edge per receiver — a fan-out gives several edges', () => {
    const producer = service('inventory', ['ProductsUpdated'], []);
    const a = service('orders', [], [{ id: 'ProductsUpdated', scenarios: 1 }]);
    const b = service('shipping', [], [{ id: 'ProductsUpdated', scenarios: 4 }]);

    const edges = linkReports([producer, a, b]);

    expect(edges).toHaveLength(2);
    expect(edges.map((edge) => edge.toService).sort()).toEqual(['orders', 'shipping']);
  });

  it('never assigns an edge from a service to itself', () => {
    const selfLoop = service('inventory', ['ProductsUpdated'], [{ id: 'ProductsUpdated', scenarios: 2 }]);

    expect(linkReports([selfLoop])).toEqual([]);
  });

  it('ignores a service without a name — neither source nor target without an identity', () => {
    const anonymousProducer = service(null, ['ProductsUpdated'], []);
    const namedConsumer = service('orders', [], [{ id: 'ProductsUpdated', scenarios: 1 }]);
    const namedProducer = service('inventory', ['ProductsUpdated'], []);
    const anonymousConsumer = service('', [], [{ id: 'ProductsUpdated', scenarios: 9 }]);

    expect(linkReports([anonymousProducer, namedConsumer])).toEqual([]);
    expect(linkReports([namedProducer, anonymousConsumer])).toEqual([]);
  });

  it('joins on the id, not on the topic — two distinct ids are not linked', () => {
    const producer = service('inventory', ['ProductsCreated'], []);
    const consumer = service('orders', [], [{ id: 'ProductsUpdated', scenarios: 1 }]);

    expect(linkReports([producer, consumer])).toEqual([]);
  });

  // A push has no id on the wire: its emitted identity is the subject, which the receiver declares as the id it
  // listens to. An upstream bus event of the same name in another case (`ProductsUpdated`) must not short-cut it.
  it('links an emitted push (subject) to the input the receiver declares under the same name', () => {
    const orders = service('orders', ['productsUpdated'], []);
    const front = service('storefront', [], [{ id: 'productsUpdated', scenarios: 1 }]);
    const upstream = service('inventory', ['ProductsUpdated'], []);

    const edges = linkReports([upstream, orders, front]);

    expect(edges).toContainEqual({
      eventId: 'productsUpdated', fromService: 'orders', toService: 'storefront', toScenarios: 1,
    });
    expect(edges.some((e) => e.fromService === 'inventory' && e.toService === 'storefront')).toBe(false);
  });

  it('links two distinct emitted ids that converge on the same receiver', () => {
    const producer = service('inventory', ['ProductsCreated', 'ProductsUpdated'], []);
    const consumer = service('orders', [], [
      { id: 'ProductsCreated', scenarios: 1 },
      { id: 'ProductsUpdated', scenarios: 1 },
    ]);

    const edges = linkReports([producer, consumer]);

    expect(edges.map((edge) => edge.eventId).sort()).toEqual(['ProductsCreated', 'ProductsUpdated']);
    expect(edges.every((edge) => edge.toService === 'orders')).toBe(true);
  });
});

describe('emittedEventIds — the output read from what the run observed', () => {
  const emittedFrom = (effect: { system: string; samples: readonly string[] }): readonly string[] =>
    effect.system.startsWith('bus:')
      ? effect.samples.map(typeFieldOf).filter((id): id is string => id !== undefined)
      : [];

  it('applies the resolver to each effect and gathers the identities', () => {
    const effects = [{ system: 'bus:inventory', samples: ['{"type":"ProductsUpdated","orderId":"o1"}'] }];

    expect(emittedEventIds(effects, emittedFrom)).toEqual(['ProductsUpdated']);
  });

  it('ignores the effects the resolver draws no identity from', () => {
    const effects = [{ system: 'db:shipping', samples: ['{"type":"NotAnEvent"}'] }];

    expect(emittedEventIds(effects, emittedFrom)).toEqual([]);
  });

  it('deduplicates identities returned several times', () => {
    const effects = [
      { system: 'bus:inventory', samples: ['{"type":"ProductsUpdated"}', '{"type":"ProductsUpdated"}'] },
    ];

    expect(emittedEventIds(effects, emittedFrom)).toEqual(['ProductsUpdated']);
  });
});

describe('typeFieldOf — the type of an observed payload (convention 009)', () => {
  it('reads a flat type', () => {
    expect(typeFieldOf('{"type":"ProductsUpdated","orderId":"o1"}')).toBe('ProductsUpdated');
  });

  it('reads the type of a nested envelope { type, payload }', () => {
    expect(typeFieldOf('{"type":"ProductsCreated","payload":{"id":"d2"}}')).toBe('ProductsCreated');
  });

  it('returns undefined rather than inventing one: non-JSON, no type, non-string type', () => {
    expect(typeFieldOf('not json')).toBeUndefined();
    expect(typeFieldOf('{"noType":true}')).toBeUndefined();
    expect(typeFieldOf('{"type":123}')).toBeUndefined();
  });
});

describe('downstreamChains — what a received event leads to, service after service', () => {
  const edge = (fromService: string, toService: string, eventId: string): CrossServiceEdge =>
    ({ eventId, fromService, toService, toScenarios: 1 });
  const scenario = (receives: string[], emits: string[] = []) => ({ events: receives, emittedEvents: emits });

  // inventory pushes to orders, which pushes to the front when it receives the states.
  const productToFront = [edge('inventory', 'orders', 'ProductsUpdated'), edge('orders', 'front', 'productsUpdated')];
  const relayingOrders = relaysOf([{ name: 'orders', scenarios: [scenario(['ProductsUpdated'], ['productsUpdated'])] }]);

  it('follows the event the receiving scenario emits in turn, each hop carrying the next', () => {
    const chains = downstreamChains(productToFront, productToFront[0]!, relayingOrders, 4);

    expect(chains).toHaveLength(1);
    expect(chains[0]?.edge.toService).toBe('front');
    expect(chains[0]?.onward).toEqual([]);
  });

  it('stops where the scenario that receives the event emits nothing, though its service emits elsewhere', () => {
    const edges = [edge('customers', 'notifications', 'CustomerDeleted'), edge('notifications', 'storefront', 'orderShipped')];
    const relays = relaysOf([
      { name: 'notifications', scenarios: [scenario(['CustomerDeleted']), scenario(['OrderShipped'], ['orderShipped'])] },
    ]);

    expect(downstreamChains(edges, edges[0]!, relays, 4)).toEqual([]);
  });

  it('goes on by what the receiving scenarios emit only, not by what the other scenarios of the service emit', () => {
    const edges = [
      edge('orders', 'shipping', 'OrderCancelled'),
      edge('shipping', 'notifications', 'ShipmentCancelled'),
      edge('shipping', 'notifications', 'OrderShipped'),
    ];
    const relays = relaysOf([
      { name: 'shipping', scenarios: [scenario(['OrderCancelled'], ['ShipmentCancelled']), scenario([], ['OrderShipped'])] },
    ]);

    expect(downstreamChains(edges, edges[0]!, relays, 4).map((chain) => chain.edge.eventId)).toEqual(['ShipmentCancelled']);
  });

  it('follows no hop past a service whose scenarios say nothing of what they emit', () => {
    expect(downstreamChains(productToFront, productToFront[0]!, relaysOf([]), 4)).toEqual([]);
  });

  it('stops at maxDepth', () => {
    expect(downstreamChains(productToFront, productToFront[0]!, relayingOrders, 0)).toEqual([]);
  });

  // A chain is a path, not a round: a cycle does not unfold forever.
  it('cuts a cycle', () => {
    const edges = [edge('a', 'b', 'x'), edge('b', 'a', 'y'), edge('a', 'b', 'x')];
    const relays = relaysOf([
      { name: 'b', scenarios: [scenario(['x'], ['y'])] },
      { name: 'a', scenarios: [scenario(['y'], ['x'])] },
    ]);

    expect(downstreamChains(edges, edges[0]!, relays, 10)).toEqual([]);
  });

  it('does not go back to a service passed as seen', () => {
    const edges = [edge('inventory', 'orders', 'e'), edge('orders', 'inventory', 'z')];
    const relays = relaysOf([{ name: 'orders', scenarios: [scenario(['e'], ['z'])] }]);

    expect(downstreamChains(edges, edges[0]!, relays, 4, ['inventory'])).toEqual([]);
  });
});

describe('edgesFrom — the edges leaving a given emission', () => {
  it('returns only the edges of this service for this id', () => {
    const edges = [
      { eventId: 'ProductsUpdated', fromService: 'inventory', toService: 'orders', toScenarios: 3 },
      { eventId: 'ProductsUpdated', fromService: 'inventory', toService: 'shipping', toScenarios: 1 },
      { eventId: 'NotificationCreated', fromService: 'notifications', toService: 'orders', toScenarios: 2 },
    ];

    const fromInventory = edgesFrom(edges, 'inventory', 'ProductsUpdated');

    expect(fromInventory).toHaveLength(2);
    expect(fromInventory.every((edge) => edge.fromService === 'inventory')).toBe(true);
  });

  it('returns empty when no edge leaves this emission', () => {
    const edges = [
      { eventId: 'NotificationCreated', fromService: 'notifications', toService: 'orders', toScenarios: 2 },
    ];

    expect(edgesFrom(edges, 'inventory', 'ProductsUpdated')).toEqual([]);
  });
});

describe('reactionEffectsForScenario', () => {
  // Push case (orders): the effect's system (`push:client`) differs from the run observable
  // (`ws:productsUpdated`), so correlating by system would empty the payload.
  it('keeps the payload of an output even when its system differs from the observable', () => {
    const effects = [{ family: 'push', label: 'Real-time push', system: 'push:client' }];
    const observed = [{ system: 'ws:productsUpdated', samples: ['{"sku":"sku-1"}'] }];

    expect(reactionEffectsForScenario(effects, [], observed)).toEqual([
      { family: 'push', label: 'Real-time push', system: 'push:client', samples: ['{"sku":"sku-1"}'] },
    ]);
  });

  // Event + database case (notifications): left in, the DB row leaks into the emitted event's card as a ghost column.
  it('drops the internal state to keep only the external output', () => {
    const effects = [{ family: 'event', label: 'Event', system: 'kafka:notification' }];
    const stateChanges = [{ key: 'db:notification.notification.created' }];
    const observed = [
      { system: 'db:notification.notification.created', samples: ['{"sku":"sku-1"}'] },
      { system: 'kafka:notification', samples: ['{"type":"NotificationCreated"}'] },
    ];

    expect(reactionEffectsForScenario(effects, stateChanges, observed)).toEqual([
      { family: 'event', label: 'Event', system: 'kafka:notification', samples: ['{"type":"NotificationCreated"}'] },
    ]);
  });

  // A toast (ui state) is not internal: it is the front's visible reaction, at the end of the chain.
  it('keeps a ui state as a reaction, with its projected payload', () => {
    const stateChanges = [{ key: 'dom:layout::toasts', family: 'ui', label: 'toasts', system: 'dom:layout::toasts' }];
    const observed = [{ system: 'dom:layout::toasts', samples: ['{"status":"success","title":"Product price updated"}'] }];

    expect(reactionEffectsForScenario([], stateChanges, observed)).toEqual([
      { family: 'ui', label: 'toasts', system: 'dom:layout::toasts', samples: ['{"status":"success","title":"Product price updated"}'] },
    ]);
  });

  it('returns an empty array when the scenario has no output', () => {
    expect(reactionEffectsForScenario([], [{ key: 'db:notification.notification.created' }], [])).toEqual([]);
  });
});

describe('receivedPayloadFor — the payload the consumer received (the start of the chain)', () => {
  // It is the consumer's own fixture, not the producer's emission: both ends of an edge may differ.
  it('returns the samples of the received event, for the requested id', () => {
    const received = [{ id: 'ProductsUpdated', samples: ['{"sku":"sku-orders"}'] }];

    expect(receivedPayloadFor(received, 'ProductsUpdated')).toEqual(['{"sku":"sku-orders"}']);
  });

  it('keeps only the joined id, ignoring the other received events', () => {
    const received = [
      { id: 'ProductsUpdated', samples: ['{"sku":"sku-1"}'] },
      { id: 'ProductRemoved', samples: ['{"sku":"sku-2"}'] },
    ];

    expect(receivedPayloadFor(received, 'ProductsUpdated')).toEqual(['{"sku":"sku-1"}']);
  });

  it('deduplicates identical samples coming from several scenarios', () => {
    const received = [
      { id: 'ProductsUpdated', samples: ['{"sku":"sku-1"}'] },
      { id: 'ProductsUpdated', samples: ['{"sku":"sku-1"}', '{"sku":"sku-2"}'] },
    ];

    expect(receivedPayloadFor(received, 'ProductsUpdated')).toEqual([
      '{"sku":"sku-1"}',
      '{"sku":"sku-2"}',
    ]);
  });

  it('returns an empty array when the consumer received nothing for this id', () => {
    expect(receivedPayloadFor([], 'ProductsUpdated')).toEqual([]);
    expect(receivedPayloadFor([{ id: 'Autre', samples: ['{}'] }], 'ProductsUpdated')).toEqual([]);
  });
});

describe('publishedPayloadFor — what a producer published of an event, from its own run', () => {
  const isPush = (system: string) => system.startsWith('push:');

  it('takes the first message whose envelope names the event', () => {
    const observed = [
      { system: 'bus:inventory', samples: ['{"type":"StockShortage","payload":{}}', '{"type":"OrderConfirmed","payload":{"orderId":"o-1"}}'] },
      { system: 'bus:inventory', samples: ['{"type":"OrderConfirmed","payload":{"orderId":"o-2"}}'] },
    ];

    expect(publishedPayloadFor(observed, 'OrderConfirmed', isPush)).toBe('{"type":"OrderConfirmed","payload":{"orderId":"o-1"}}');
  });

  it('takes a push by its subject, the name it has on the wire', () => {
    const observed = [{ system: 'push:client:orderDelivered', samples: ['{"orderId":"o-1001"}'] }];

    expect(publishedPayloadFor(observed, 'orderDelivered', isPush)).toBe('{"orderId":"o-1001"}');
  });

  it('has none when the run observed no message of the event', () => {
    expect(publishedPayloadFor([{ system: 'db:orders', samples: ['{"id":1}'] }], 'OrderConfirmed', isPush)).toBeUndefined();
  });
});
