import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { check } from '../../src/model/check';

let root: string;

const FEATURE = 'Feature: Shipping\n\n  Scenario: Prepare\n    Given an order exists\n';

const EVENTS = `import { Messages } from '@semantic-cucumber/cucumber';

export const orderConfirmed = Messages.create<OrderConfirmation>({ topic: 'inventory', name: 'OrderConfirmed' });
export const orderCancelled = Messages.create<OrderCancellation>({ topic: 'orders', name: 'OrderCancelled', factory: 'carrier' });
export const parcelShipped = Messages.create<Shipment>({ topic: 'shipping', name: 'ParcelShipped' });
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

const USE_CASE_DECLARING_ITS_EVENT = `import { Messages, UseCases } from '@semantic-cucumber/cucumber';

export const restock = UseCases.create({
  description: 'Restock',
  message: Messages.create<Delivery>({ topic: 'suppliers', name: 'DeliveryReceived' }),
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

const ONE_FACTORY = '{ envelope: (messageName, payload) => ({ type: messageName, payload }) }';
const TWO_FACTORIES = '{ envelope: (messageName, payload) => ({ type: messageName, payload }), carrier: toCarrier }';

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
    project({ 'semantics/messages/inventory.ts': EVENTS, 'semantics/domains/shipping/use-cases.ts': USE_CASES });

    expect(check({ root }).missingFactories).toEqual([
      { file: 'semantics/messages/inventory.ts', line: 3, event: 'OrderConfirmed' },
      { file: 'semantics/messages/inventory.ts', line: 4, event: 'OrderCancelled' },
    ]);
  });

  it('names the event a use case declares in its own message entry', () => {
    project({ 'semantics/domains/stock/use-cases.ts': USE_CASE_DECLARING_ITS_EVENT });

    expect(check({ root }).missingFactories).toEqual([{ file: 'semantics/domains/stock/use-cases.ts', line: 5, event: 'DeliveryReceived' }]);
  });

  it('says nothing when a channel declares one', () => {
    project({
      'semantics/messages/inventory.ts': EVENTS,
      'semantics/domains/shipping/use-cases.ts': USE_CASES,
      'semantics/init.ts': busDeclaring(TWO_FACTORIES),
    });

    expect(check({ root }).missingFactories).toEqual([]);
  });

  // A front declares its channel through its adapter package: that file imports neither Cucumber nor the systems.
  it('says nothing when the channel is declared in a file that imports the library through an adapter', () => {
    project({
      'semantics/messages/inventory.ts': EVENTS,
      'semantics/domains/shipping/use-cases.ts': USE_CASES,
      'semantics/browser.ts': `import { front } from '@semantic-cucumber/system';\n\nexport const infra = front({ baseUrl }).withPush('websocket', { url, messageFactories: ${TWO_FACTORIES} });\n`,
    });

    expect(check({ root }).missingFactories).toEqual([]);
  });

  // Events the service only publishes are observed, never shaped: they need no factory.
  it('says nothing when no use case is triggered by an event', () => {
    project({ 'semantics/messages/inventory.ts': EVENTS, 'semantics/domains/shipping/use-cases.ts': USE_CASE_OF_A_ROUTE });

    expect(check({ root }).missingFactories).toEqual([]);
  });

  // The factories given through a constant are not read: refusing here would refuse a project that declares some.
  it('says nothing when the factories are given through a constant', () => {
    project({
      'semantics/messages/inventory.ts': EVENTS,
      'semantics/domains/shipping/use-cases.ts': USE_CASES,
      'semantics/init.ts': busDeclaring('sharedFactories'),
    });

    expect(check({ root }).missingFactories).toEqual([]);
  });
});

describe('an event that names no message factory while its channel declares several', () => {
  it('names the event a use case is triggered by, the factories beside it', () => {
    project({
      'semantics/messages/inventory.ts': EVENTS,
      'semantics/domains/shipping/use-cases.ts': USE_CASES,
      'semantics/init.ts': busDeclaring(TWO_FACTORIES),
    });

    expect(check({ root }).unnamedFactories).toEqual([
      { file: 'semantics/messages/inventory.ts', line: 3, event: 'OrderConfirmed', declared: ['envelope', 'carrier'] },
    ]);
  });

  it('says nothing when the channel declares a single factory, which the event then takes', () => {
    project({
      'semantics/messages/inventory.ts': EVENTS,
      'semantics/domains/shipping/use-cases.ts': USE_CASES,
      'semantics/init.ts': busDeclaring(ONE_FACTORY),
    });

    expect(check({ root }).unnamedFactories).toEqual([]);
  });

  // Which channel carries an event is not read: one channel of a single factory leaves the event a factory to take.
  it('says nothing when one of the channels declares a single factory', () => {
    project({
      'semantics/messages/inventory.ts': EVENTS,
      'semantics/domains/shipping/use-cases.ts': USE_CASES,
      'semantics/init.ts': busDeclaring(TWO_FACTORIES),
      'semantics/browser.ts': `import { front } from '@semantic-cucumber/cucumber';\n\nexport const browser = front().withPush('websocket', { url, messageFactories: ${ONE_FACTORY} });\n`,
    });

    expect(check({ root }).unnamedFactories).toEqual([]);
  });

  it('says nothing of an event no use case is triggered by', () => {
    project({
      'semantics/messages/inventory.ts': EVENTS,
      'semantics/domains/shipping/use-cases.ts': USE_CASE_OF_A_ROUTE,
      'semantics/init.ts': busDeclaring(TWO_FACTORIES),
    });

    expect(check({ root }).unnamedFactories).toEqual([]);
  });
});

describe('one address declared on two buses', () => {
  const declared = (bus: string) => `import { Messages } from '@semantic-cucumber/cucumber';

export const audit = Messages.create({ ${bus}topic: 'audits', name: 'AuditRequested' });
`;

  it('is two events, not one declared twice', () => {
    project({ 'semantics/messages/shop.ts': declared(''), 'semantics/messages/auditor.ts': declared("bus: 'audit', ") });

    expect(check({ root }).duplicateEvents).toEqual([]);
  });
});

describe('one message name on two addresses', () => {
  const declared = (topic: string) => `import { Messages } from '@semantic-cucumber/cucumber';

export const cancelled = Messages.create({ topic: '${topic}', name: 'Cancelled' });
`;

  it('is told with each topic and place', () => {
    project({ 'semantics/messages/sales.ts': declared('orders'), 'semantics/messages/billing.ts': declared('billing') });

    expect(check({ root }).sharedMessageNames).toEqual([
      {
        name: 'Cancelled',
        sites: [
          { topic: 'billing', file: 'semantics/messages/billing.ts', line: 3 },
          { topic: 'orders', file: 'semantics/messages/sales.ts', line: 3 },
        ],
      },
    ]);
  });

  it('is told of one topic declared on two buses', () => {
    project({
      'semantics/messages/sales.ts': declared('orders'),
      'semantics/messages/ledger.ts': declared('orders').replace('{ topic', "{ bus: 'ledger', topic"),
    });

    expect(check({ root }).sharedMessageNames[0]?.sites.map(({ bus }) => bus)).toEqual([undefined, 'ledger']);
  });

  it('is not told of one address declared twice, which is already refused', () => {
    project({ 'semantics/messages/sales.ts': declared('orders'), 'semantics/messages/billing.ts': declared('orders') });

    expect(check({ root }).sharedMessageNames).toEqual([]);
  });
});
