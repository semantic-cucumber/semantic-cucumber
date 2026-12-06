import { afterEach, describe, expect, it } from 'vitest';
import { UseCase, UseCases } from '../../../src/runtime/use-cases/use-case';
import { Actor } from '../../../src/runtime/actors/actor';
import { forgetHttp, useHttp, type HttpRequest } from '../../../src/runtime/systems/http-client';

const startShipment = UseCase.define({
  description: 'Start a shipment',
  exec: (_actor, { order }: { order: string }) => ({ started: true, order }),
});

const newAlice = () => new Actor('Alice', 'customer');

describe('performs', () => {
  it('performs a use case and keeps what it returned', async () => {
    const other = UseCase.define({ description: 'Delete user', exec: () => ({ deleted: true }) });
    const alice = newAlice();

    await alice.performs(other);

    expect(alice.resultOf(other)).toEqual({ deleted: true });
  });
});

describe('Action', () => {
  // The description is model data, not a label: it turns "POST /v1/shipment" into "Start a shipment" in the matrix.
  it('carries its description', () => {
    expect(startShipment.description).toBe('Start a shipment');
  });

  it('is immutable: what varies lives in the actor', async () => {
    const alice = newAlice();
    const buyer = new Actor('Bob', 'customer');

    await alice.performs(startShipment, { order: 'o-1' });

    expect(alice.resultOf(startShipment)).toEqual({ started: true, order: 'o-1' });
    expect(() => buyer.resultOf(startShipment)).toThrow('"Bob" played no use case in this scenario.');
  });
});

describe('performs', () => {
  it('returns the result and keeps it', async () => {
    const alice = newAlice();

    const returned = await alice.performs(startShipment, { order: 'o-1' });

    expect(returned).toEqual({ started: true, order: 'o-1' });
    expect(alice.resultOf(startShipment)).toEqual(returned);
  });

  it('keeps the result of the last time a use case was played', async () => {
    const alice = newAlice();

    await alice.performs(startShipment, { order: 'o-1' });
    await alice.performs(startShipment, { order: 'o-2' });

    expect(alice.resultOf(startShipment).order).toBe('o-2');
  });
});

describe('resultOf', () => {
  const ping = UseCase.define({ description: 'Ping', exec: () => 'pong' });

  // An absent value flowing through an assertion was the costliest defect met: 181 steps failed far from their cause.
  it('says what is missing when no When took place, and that the When must come first', () => {
    expect(() => newAlice().resultOf(ping)).toThrow(/"Alice" played no use case in this scenario.*check that the When comes first/s);
  });

  it('says which use cases the actor played when the one asked for is not among them', async () => {
    const alice = newAlice();
    await alice.performs(startShipment, { order: 'o-1' });

    expect(() => alice.resultOf(ping)).toThrow('"Alice" did not perform "Ping" in this scenario, and performed "Start a shipment".');
  });

  it('says that the use case ended without a result when its exec threw', async () => {
    const failing = UseCase.define({
      description: 'Cancel the order',
      exec: () => {
        throw new Error('refused');
      },
    });
    const alice = newAlice();
    await alice.performs(failing).catch(() => undefined);

    expect(() => alice.resultOf(failing)).toThrow('"Alice" performed "Cancel the order", which ended without a result.');
  });

  it('gives no earlier result of a use case whose last time ended without one', async () => {
    let refused = false;
    const cancel = UseCase.define({
      description: 'Cancel the order',
      exec: () => {
        if (refused) throw new Error('refused');
        return { cancelled: true };
      },
    });
    const alice = newAlice();
    await alice.performs(cancel);
    refused = true;
    await alice.performs(cancel).catch(() => undefined);

    expect(() => alice.resultOf(cancel)).toThrow('"Alice" performed "Cancel the order", which ended without a result.');
  });
});

describe('an action triggered over HTTP', () => {
  const sent: HttpRequest[] = [];
  const recordingTransport = () =>
    useHttp({
      send: async (request) => {
        sent.push(request);
        return { status: 200, headers: {}, body: undefined };
      },
    });

  afterEach(() => {
    forgetHttp();
    sent.length = 0;
  });

  it('calls the route its http section declares', async () => {
    recordingTransport();
    const readOrder = UseCases.create({
      description: 'Read an order',
      http: {
        route: { method: 'GET', path: '/orders/:id' },
        access: 'authenticated',
        exec: (http, { id }: { id: string }) => http.call({ params: { id } }),
      },
    });

    await newAlice().performs(readOrder, { id: 'o-1' });

    expect(sent.map(({ method, path }) => `${method} ${path}`)).toEqual(['GET /orders/o-1']);
  });

  // One use case, several endpoints, each a complete trigger chosen by its name.
  const listOrders = () =>
    UseCases.create({
      description: 'List the orders',
      http: {
        v1: { route: { method: 'GET', path: '/v1/orders' }, access: 'authenticated', exec: (http) => http.call() },
        v2: { route: { method: 'GET', path: '/v2/orders' }, access: 'authenticated', exec: (http, { page }: { page: number }) => http.call({ query: `?page=${page}` }) },
      },
    });

  it('calls the route of the trigger the step chooses by its name, with that trigger’s arguments', async () => {
    recordingTransport();

    await newAlice().performs(listOrders().by('v2'), { page: 2 });
    await newAlice().performs(listOrders().by('v1'));

    expect(sent.map(({ method, path }) => `${method} ${path}`)).toEqual(['GET /v2/orders', 'GET /v1/orders']);
    expect(sent[0]?.query).toContain('page=2');
  });

  it('finds the call made through a trigger by the use case, and by that trigger alone', async () => {
    recordingTransport();
    const orders = listOrders();
    const alice = newAlice();

    const played = await alice.performs(orders.by('v1'));

    expect(alice.resultOf(orders)).toBe(played);
    expect(alice.resultOf(orders.by('v1'))).toBe(played);
    expect(() => alice.resultOf(orders.by('v2'))).toThrow('"Alice" did not perform "List the orders" (v2) in this scenario, and performed "List the orders" (v1).');
  });

  it('keeps under the use case the result of the last trigger played, and under a trigger its own', async () => {
    recordingTransport();
    const orders = listOrders();
    const alice = newAlice();

    const first = await alice.performs(orders.by('v1'));
    const second = await alice.performs(orders.by('v2'), { page: 2 });

    expect(alice.resultOf(orders)).toBe(second);
    expect(alice.resultOf(orders.by('v1'))).toBe(first);
  });

  it('names its triggers', () => {
    expect(listOrders().triggers).toEqual(['v1', 'v2']);
  });

  it('is refused when played without saying which trigger', async () => {
    await expect(newAlice().performs(listOrders() as unknown as typeof startShipment, { order: 'o-1' })).rejects.toThrow(
      'The use case "List the orders" has several triggers (v1, v2): choose one with .by(\'<name>\').',
    );
  });

  it('is refused when asked for a trigger it does not declare', () => {
    expect(() => listOrders().by('V3' as never)).toThrow(
      'The use case "List the orders" has no trigger "V3": its triggers are v1, v2.',
    );
  });

  it('is refused when a trigger’s route does not say its path', () => {
    expect(() =>
      UseCases.create({
        description: 'Place an order',
        http: {
          current: { route: { method: 'POST', path: '/orders' }, access: 'public', exec: () => 1 },
          legacy: { route: { method: 'POST' }, access: 'public', exec: () => 1 },
        },
      } as never),
    ).toThrow("The use case \"Place an order\" declares the route of its trigger legacy without its path: write route: { method: 'GET', path: '/…' }.");
  });

  it('is refused when a trigger does not say who may call it', () => {
    expect(() =>
      UseCases.create({
        description: 'Place an order',
        http: {
          current: { route: { method: 'POST', path: '/orders' }, access: 'public', exec: () => 1 },
          legacy: { route: { method: 'POST', path: '/api/orders' }, exec: () => 1 },
        },
      } as never),
    ).toThrow("The use case \"Place an order\" does not say who may call POST /api/orders (its trigger legacy): write access: 'authenticated', 'restricted', 'public' or 'login'.");
  });

  // Refused when it loads, for a suite whose loader does not type-check (tsx, ts-node transpile-only).
  it('is refused when nothing triggers it', () => {
    expect(() => UseCases.create({ description: 'Read an order' } as never)).toThrow(
      'The use case "Read an order" says no way to trigger it: give it an http section (route, access, exec), a ui section (access, exec) or a message (an event declared with Events.message).',
    );
  });

  it('is refused when its route does not say its method', () => {
    expect(() =>
      UseCases.create({ description: 'Read an order', http: { route: { path: '/orders/:id' }, access: 'public', exec: () => 1 } } as never),
    ).toThrow("The use case \"Read an order\" declares a route without its method: write route: { method: 'GET', path: '/…' }.");
  });

  it('is refused when it does not say who may call it', () => {
    expect(() =>
      UseCases.create({ description: 'Read an order', http: { route: { method: 'GET', path: '/orders/:id' }, exec: () => 1 } } as never),
    ).toThrow("The use case \"Read an order\" does not say who may call GET /orders/:id: write access: 'authenticated', 'restricted', 'public' or 'login'.");
  });
});
