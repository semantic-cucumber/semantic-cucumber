import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { check } from '../../src/model/check';

let root: string;

const FEATURE = 'Feature: Shipping\n\n  Scenario: Prepare\n    Given an order exists\n';

const EVENTS = `import { Events } from '@semantic-cucumber/cucumber';

export const orderConfirmed = Events.message<OrderConfirmation>({ topic: 'inventory', event: 'OrderConfirmed' });
export const orderCancelled = Events.message<OrderCancellation>({ topic: 'orders', event: 'OrderCancelled', factory: 'carrier' });
export const parcelShipped = Events.message<Shipment>({ topic: 'shipping', event: 'ParcelShipped' });
`;

const USE_CASES = `import { UseCases } from '@semantic-cucumber/cucumber';

export const prepareShipment = UseCases.create({
  description: 'Prepare a shipment',
  message: orderConfirmed,
});

export const cancelShipment = UseCases.create({
  description: 'Cancel a shipment',
  message: orderCancelled,
});
`;

const USE_CASE_DECLARING_ITS_EVENT = `import { Events, UseCases } from '@semantic-cucumber/cucumber';

export const restock = UseCases.create({
  description: 'Restock',
  message: Events.message<Delivery>({ topic: 'suppliers', event: 'DeliveryReceived' }),
});
`;

const USE_CASE_OF_A_ROUTE = `import { UseCases } from '@semantic-cucumber/cucumber';

export const trackParcel = UseCases.create({
  description: 'Track a parcel',
  http: { route: { method: 'GET', path: '/parcels/:id' }, access: 'public', exec: (http) => http.call() },
});
`;

const busDeclaring = (factories: string): string => `import { back } from '@semantic-cucumber/cucumber';

export const infra = back().withBus({ url, messageFactories: ${factories} });
`;

const ONE_FACTORY = '{ envelope: (eventName, payload) => ({ type: eventName, payload }) }';
const TWO_FACTORIES = '{ envelope: (eventName, payload) => ({ type: eventName, payload }), carrier: toCarrier }';

function project(files: Readonly<Record<string, string>>): void {
  for (const [relative, content] of Object.entries({ 'features/shipping/prepare.feature': FEATURE, ...files })) {
    fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
    fs.writeFileSync(path.join(root, relative), content);
  }
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-message-factories-'));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('a project that delivers events and declares no message factory', () => {
  it('names each event a use case is triggered by, where it is declared', () => {
    project({ 'semantics/events/inventory.ts': EVENTS, 'semantics/domains/shipping/use-cases.ts': USE_CASES });

    expect(check({ root }).missingFactories).toEqual([
      { file: 'semantics/events/inventory.ts', line: 3, event: 'OrderConfirmed' },
      { file: 'semantics/events/inventory.ts', line: 4, event: 'OrderCancelled' },
    ]);
  });

  it('names the event a use case declares in its own message entry', () => {
    project({ 'semantics/domains/stock/use-cases.ts': USE_CASE_DECLARING_ITS_EVENT });

    expect(check({ root }).missingFactories).toEqual([{ file: 'semantics/domains/stock/use-cases.ts', line: 5, event: 'DeliveryReceived' }]);
  });

  it('says nothing when a channel declares one', () => {
    project({
      'semantics/events/inventory.ts': EVENTS,
      'semantics/domains/shipping/use-cases.ts': USE_CASES,
      'semantics/init.ts': busDeclaring(TWO_FACTORIES),
    });

    expect(check({ root }).missingFactories).toEqual([]);
  });

  // A front declares its channel through its adapter package: that file imports neither Cucumber nor the systems.
  it('says nothing when the channel is declared in a file that imports the library through an adapter', () => {
    project({
      'semantics/events/inventory.ts': EVENTS,
      'semantics/domains/shipping/use-cases.ts': USE_CASES,
      'semantics/browser.ts': `import { front } from '@semantic-cucumber/playwright';\n\nexport const infra = front({ baseUrl }).withPush('websocket', { url, messageFactories: ${TWO_FACTORIES} });\n`,
    });

    expect(check({ root }).missingFactories).toEqual([]);
  });

  // Events the service only publishes are observed, never shaped: they need no factory.
  it('says nothing when no use case is triggered by an event', () => {
    project({ 'semantics/events/inventory.ts': EVENTS, 'semantics/domains/shipping/use-cases.ts': USE_CASE_OF_A_ROUTE });

    expect(check({ root }).missingFactories).toEqual([]);
  });

  // The factories given through a constant are not read: refusing here would refuse a project that declares some.
  it('says nothing when the factories are given through a constant', () => {
    project({
      'semantics/events/inventory.ts': EVENTS,
      'semantics/domains/shipping/use-cases.ts': USE_CASES,
      'semantics/init.ts': busDeclaring('sharedFactories'),
    });

    expect(check({ root }).missingFactories).toEqual([]);
  });
});

describe('an event that names no message factory while its channel declares several', () => {
  it('names the event a use case is triggered by, the factories beside it', () => {
    project({
      'semantics/events/inventory.ts': EVENTS,
      'semantics/domains/shipping/use-cases.ts': USE_CASES,
      'semantics/init.ts': busDeclaring(TWO_FACTORIES),
    });

    expect(check({ root }).unnamedFactories).toEqual([
      { file: 'semantics/events/inventory.ts', line: 3, event: 'OrderConfirmed', declared: ['envelope', 'carrier'] },
    ]);
  });

  it('says nothing when the channel declares a single factory, which the event then takes', () => {
    project({
      'semantics/events/inventory.ts': EVENTS,
      'semantics/domains/shipping/use-cases.ts': USE_CASES,
      'semantics/init.ts': busDeclaring(ONE_FACTORY),
    });

    expect(check({ root }).unnamedFactories).toEqual([]);
  });

  // Which channel carries an event is not read: one channel of a single factory leaves the event a factory to take.
  it('says nothing when one of the channels declares a single factory', () => {
    project({
      'semantics/events/inventory.ts': EVENTS,
      'semantics/domains/shipping/use-cases.ts': USE_CASES,
      'semantics/init.ts': busDeclaring(TWO_FACTORIES),
      'semantics/browser.ts': `import { front } from '@semantic-cucumber/cucumber';\n\nexport const browser = front().withPush('websocket', { url, messageFactories: ${ONE_FACTORY} });\n`,
    });

    expect(check({ root }).unnamedFactories).toEqual([]);
  });

  it('says nothing of an event no use case is triggered by', () => {
    project({
      'semantics/events/inventory.ts': EVENTS,
      'semantics/domains/shipping/use-cases.ts': USE_CASE_OF_A_ROUTE,
      'semantics/init.ts': busDeclaring(TWO_FACTORIES),
    });

    expect(check({ root }).unnamedFactories).toEqual([]);
  });
});
