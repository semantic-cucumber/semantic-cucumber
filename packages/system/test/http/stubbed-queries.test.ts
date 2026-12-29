import { afterEach, describe, expect, it } from 'vitest';
import type { WiremockAdminClient } from '../../src/http/wiremock-admin-client';
import { Operation } from '../../src/http/operations/operation';
import { createOperations } from '../../src/http/operations/operation-composite';
import { WiremockDriver } from '../../src/http/wiremock.driver';
import { forgetStubbedQueries, stubbedCommands, stubbedQueries, stubMarkOf } from '../../src/http/stubbed-queries';

afterEach(() => forgetStubbedQueries());

function silentDriver(journal: readonly object[] = []): WiremockDriver {
  const client: WiremockAdminClient = {
    async getJson<T>(): Promise<T> {
      // Newest first, as WireMock answers.
      return { requests: [...journal].reverse() } as T;
    },
    async postJson<T>(): Promise<T> {
      return { id: 'stub-1' } as T;
    },
    async putJson<T>(): Promise<T> {
      return undefined as T;
    },
    async deleteJson<T>(): Promise<T> {
      return undefined as T;
    },
    async putText(): Promise<void> {},
  };
  return WiremockDriver.of(client);
}

const readOrder = () =>
  createOperations({ name: 'orders' }, silentDriver(), {
    readOrder: Operation.query({ description: 'Read an order', match: { method: 'GET', path: '/orders/:orderId' } }),
  }).readOrder;

const cancelLabel = () =>
  createOperations({ name: 'carrier' }, silentDriver(), {
    cancelLabel: Operation.command({ description: 'Cancel a label', match: { method: 'DELETE', path: '/labels/:trackingNumber' } }),
  }).cancelLabel;

describe('the registry of stubbed queries', () => {
  it('is empty while no query is primed', () => {
    expect(stubbedQueries()).toEqual([]);
  });

  it('registers a query once a Given stubs it (succeeds)', async () => {
    const query = readOrder();
    await query.succeedsWith(200, { owners: [] });

    expect(stubbedQueries()).toContain(query);
  });

  it('also registers through failsWith and whenBody, once the chain says it answers', async () => {
    const refusing = readOrder();
    await refusing.failsWith(409);
    const byBody = readOrder();
    await byBody.whenBody.equals({ id: 1 }).succeedsWith(200);

    expect(stubbedQueries()).toEqual(expect.arrayContaining([refusing, byBody]));
  });

  it('is forgotten between two scenarios', async () => {
    await readOrder().succeedsWith(200, {});
    expect(stubbedQueries()).toHaveLength(1);

    forgetStubbedQueries();

    expect(stubbedQueries()).toEqual([]);
  });
});

describe('the registry of stubbed commands', () => {
  it('registers a command once a Given stubs it, apart from the queries', async () => {
    const succeeding = cancelLabel();
    await succeeding.succeedsWith(200, { trackingNumber: 'TRK-1' });
    const failing = cancelLabel();
    await failing.failsWith(409);
    const byBody = cancelLabel();
    await byBody.whenBody.equals({ id: 1 }).succeedsWith(200);

    expect(stubbedCommands()).toEqual([succeeding, failing, byBody]);
    expect(stubbedQueries()).toEqual([]);
  });

  it('is forgotten between two scenarios, with the queries', async () => {
    await cancelLabel().succeedsWith(200);

    forgetStubbedQueries();

    expect(stubbedCommands()).toEqual([]);
  });
});

describe('the mark of a stubbed operation', () => {
  const callOf = (url: string) => ({ request: { method: 'GET', url }, response: { status: 200 } });
  // A read of the journal is shared until the next turn of the event loop, which a real call always takes.
  const aCallLater = () => new Promise((resolve) => setTimeout(resolve, 0));
  const readOrderOn = (journal: object[]) =>
    createOperations({ name: 'orders' }, silentDriver(journal), {
      readOrder: Operation.query({ description: 'Read an order', match: { method: 'GET', path: '/orders/:orderId' } }),
    }).readOrder;

  it('is taken when the stub is set up, so that a call the same step then makes comes after it', async () => {
    const journal = [callOf('/orders/o-0')];
    const query = readOrderOn(journal);

    await query.succeedsWith(200, {});
    await aCallLater();
    journal.push(callOf('/orders/o-1'));

    expect(await query.since((await stubMarkOf(query))!)).toHaveLength(1);
  });

  it('stays the one of the first stub, a call between two stubs of the operation still after it', async () => {
    const journal: object[] = [];
    const query = readOrderOn(journal);

    await query.whenParams({ orderId: 'o-1' }).succeedsWith(200, {});
    await aCallLater();
    journal.push(callOf('/orders/o-1'));
    await query.whenParams({ orderId: 'o-2' }).succeedsWith(200, {});
    await aCallLater();

    expect(await query.since((await stubMarkOf(query))!)).toHaveLength(1);
  });

  it('is taken for a command and for an outage too', async () => {
    const journal = [callOf('/orders/o-0')];
    const down = readOrderOn(journal);
    const command = createOperations({ name: 'orders' }, silentDriver(journal), {
      cancelOrder: Operation.command({ description: 'Cancel an order', match: { method: 'GET', path: '/orders/:orderId' } }),
    }).cancelOrder;

    await down.unavailable();
    await command.succeedsWith(200);
    await aCallLater();
    journal.push(callOf('/orders/o-1'));

    expect(await down.since((await stubMarkOf(down))!)).toHaveLength(1);
    expect(await command.since((await stubMarkOf(command))!)).toHaveLength(1);
  });

  it('is taken again by the next stub when the journal could not be read', async () => {
    let readable = false;
    const flaky: WiremockAdminClient = {
      async getJson<T>(): Promise<T> {
        if (!readable) throw new Error('the mock server did not answer');
        return { requests: [] } as T;
      },
      async postJson<T>(): Promise<T> {
        return { id: 'stub-1' } as T;
      },
      async putJson<T>(): Promise<T> {
        return undefined as T;
      },
      async deleteJson<T>(): Promise<T> {
        return undefined as T;
      },
      async putText(): Promise<void> {},
    };
    const query = createOperations({ name: 'orders' }, WiremockDriver.of(flaky), {
      readOrder: Operation.query({ description: 'Read an order', match: { method: 'GET', path: '/orders/:orderId' } }),
    }).readOrder;

    await expect(query.succeedsWith(200, {})).rejects.toThrow('the mock server did not answer');
    readable = true;
    await aCallLater();
    await query.succeedsWith(200, {});

    expect(await stubMarkOf(query)).toEqual({ at: 0 });
  });

  it('is forgotten between two scenarios', async () => {
    const query = readOrder();
    await query.succeedsWith(200, {});

    forgetStubbedQueries();

    expect(await stubMarkOf(query)).toBeUndefined();
  });
});
