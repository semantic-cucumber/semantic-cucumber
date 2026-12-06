import { afterEach, describe, expect, it } from 'vitest';
import type { HttpClient } from '../../src/http/http-client';
import { Operation } from '../../src/http/operations/operation';
import { createOperations } from '../../src/http/operations/operation-composite';
import { WiremockDriver } from '../../src/http/wiremock.driver';
import { forgetStubbedQueries, stubbedCommands, stubbedQueries } from '../../src/http/stubbed-queries';

afterEach(() => forgetStubbedQueries());

function silentDriver(): WiremockDriver {
  const client: HttpClient = {
    async getJson<T>(): Promise<T> {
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
  return new WiremockDriver(client);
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
    await query.succeeds({ owners: [] });

    expect(stubbedQueries()).toContain(query);
  });

  it('also registers through failsWith and whenBody, once the chain says it answers', async () => {
    const refusing = readOrder();
    await refusing.failsWith(409);
    const byBody = readOrder();
    await byBody.whenBody.equals({ id: 1 }).succeeds();

    expect(stubbedQueries()).toEqual(expect.arrayContaining([refusing, byBody]));
  });

  it('is forgotten between two scenarios', async () => {
    await readOrder().succeeds({});
    expect(stubbedQueries()).toHaveLength(1);

    forgetStubbedQueries();

    expect(stubbedQueries()).toEqual([]);
  });
});

describe('the registry of stubbed commands', () => {
  it('registers a command once a Given stubs it, apart from the queries', async () => {
    const succeeding = cancelLabel();
    await succeeding.succeeds({ trackingNumber: 'TRK-1' });
    const failing = cancelLabel();
    await failing.failsWith(409);
    const byBody = cancelLabel();
    await byBody.whenBody.equals({ id: 1 }).succeeds();

    expect(stubbedCommands()).toEqual([succeeding, failing, byBody]);
    expect(stubbedQueries()).toEqual([]);
  });

  it('is forgotten between two scenarios, with the queries', async () => {
    await cancelLabel().succeeds();

    forgetStubbedQueries();

    expect(stubbedCommands()).toEqual([]);
  });
});
