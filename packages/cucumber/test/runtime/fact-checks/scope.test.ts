import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { UseCase, UseCases } from '../../../src/runtime/use-cases/use-case';
import { forgetHttp, useHttp } from '../../../src/runtime/systems/http-client';
import { Actor } from '../../../src/runtime/actors/actor';
import type { SemanticOperation } from '../../../src/vocabulary/steps/convention';
import { withOperations } from '../../../src/runtime/steps/semantic-operations';
import { executionLog } from '../../../src/runtime/observation/execution-log';
import { beginScenarioTrace, endScenarioTrace } from '../../../src/model/scenario-trace';
import { dataTable, stepHarness } from '../steps/play-step';
import { builtByLibrary } from '../../built-by-library';

class GuestCustomer extends Actor {}
class Customer extends Actor {
  override scopes(): readonly string[] {
    return ["the customer's account"];
  }
}

const requests = builtByLibrary({ name: 'requests' });
const approve = UseCase.define({ description: 'Approve a request', exec: async (_actor: Actor, _input: { target?: string }) => 'approved' });

function operations() {
  const harness = stepHarness({ actors: { 'guest customer': GuestCustomer, customer: Customer } });
  const ops = withOperations(harness.define, { phrases: harness.phrases }) as unknown as Record<
    SemanticOperation,
    (...args: any[]) => any // eslint-disable-line @typescript-eslint/no-explicit-any
  >;
  return { ...harness, ops };
}

beforeEach(() => {
  beginScenarioTrace(() => 'trace-1');
});
afterEach(() => {
  endScenarioTrace();
  executionLog.reset();
});

describe('the declared scope at run time', () => {
  it('records an act with the scopes of its actor and of the resource it targets', async () => {
    const { ops, play } = operations();
    const world = {};
    ops.ResourceInScope('a pending request {hash:resource} on order {order:scope}').applyIn(requests, () => undefined);
    ops.ActorHasAccessToScope('(the ){guest:guest customer} has access to order {order:scope}', () => undefined);
    ops.ActorPerforms('(the ){approver:guest customer} approves the request {hash:resource}', ({ approver, hash }: { approver: Actor; hash: string }) =>
      approver.performs(approve, { target: hash }),
    );

    await play('a pending request "hash-1" on order "order-1"', undefined, world, 0);
    await play('the guest customer has access to order "order-2"', undefined, world, 1);
    await play('the guest customer approves the request "hash-1"', undefined, world, 2);

    expect(executionLog.snapshotScopedActs()).toEqual([
      { traceId: 'trace-1', actor: 'guest customer', actorScopes: ['order-2'], targets: [{ resource: 'hash-1', scopes: ['order-1'] }] },
    ]);
  });

  it('places the identifiers a table callback returns in the literal scope, and takes the scopes the actor class holds', async () => {
    const { ops, play } = operations();
    const world = {};
    ops.ResourceInScope('the following checkouts exist for another account', 'another account').applyIn(requests, (_db: unknown, { table }: { table: ReturnType<typeof dataTable> }) =>
      table.hashes().map((row) => row['orderId'] as string),
    );
    ops.ActorPerforms('the {customer} comments the checkout of order {order:resource}', ({ customer, order }: { customer: Actor; order: string }) =>
      customer.performs(approve, { target: order }),
    );

    await play('the following checkouts exist for another account', dataTable([{ orderId: 's-1' }, { orderId: 's-2' }]), world, 0);
    await play('the customer comments the checkout of order "s-2"', undefined, world, 1);

    expect(executionLog.snapshotScopedActs()).toEqual([
      { traceId: 'trace-1', actor: 'customer', actorScopes: ["the customer's account"], targets: [{ resource: 's-2', scopes: ['another account'] }] },
    ]);
  });

  it('records a resource nothing places with no scope, for the report to name it unjudged', async () => {
    const { ops, play } = operations();
    ops.ActorPerforms('the {customer} opens {hash:resource}', ({ customer, hash }: { customer: Actor; hash: string }) => customer.performs(approve, { target: hash }));

    await play('the customer opens "unknown"');

    expect(executionLog.snapshotScopedActs()[0]?.targets).toEqual([{ resource: 'unknown', scopes: [] }]);
  });

  it('records the status the act received, for the report to judge the scope on it', async () => {
    const { ops, play } = operations();
    const show = UseCase.define({ description: 'Show a request', exec: async (_actor: Actor, _input: { target?: string }) => ({ status: 200, headers: {}, body: { hash: 'hash-1' } }) });
    ops.ActorPerforms('the {customer} opens {hash:resource}', ({ customer, hash }: { customer: Actor; hash: string }) => customer.performs(show, { target: hash }));

    await play('the customer opens "hash-1"');

    expect(executionLog.snapshotScopedActs()[0]?.status).toBe(200);
  });

  it('records an act that throws without a status, its resources still targeted', async () => {
    const { ops, play } = operations();
    const failing = UseCase.define({ description: 'Fail', exec: async (_actor: Actor, _input: { target?: string }): Promise<never> => { throw new Error('refused'); } });
    ops.ActorPerforms('the {customer} opens {hash:resource}', ({ customer, hash }: { customer: Actor; hash: string }) => customer.performs(failing, { target: hash }));

    await play('the customer opens "hash-9"').catch(() => undefined);

    expect(executionLog.snapshotScopedActs()).toEqual([
      { traceId: 'trace-1', actor: 'customer', actorScopes: ["the customer's account"], targets: [{ resource: 'hash-9', scopes: [] }] },
    ]);
  });

  it('records nothing for an act whose phrase targets no resource', async () => {
    const { ops, play } = operations();
    ops.ActorPerforms('the {customer} lists the requests', ({ customer }: { customer: Actor }) => customer.performs(approve, {}));

    await play('the customer lists the requests');

    expect(executionLog.snapshotScopedActs()).toEqual([]);
  });

  it('takes the actor who performs, among the actors of the phrase', async () => {
    const { ops, play } = operations();
    ops.ActorPerforms(
      'the {customer} grants the {user:guest customer} the request {hash:resource}',
      ({ customer, hash }: { customer: Actor; hash: string }) => customer.performs(approve, { target: hash }),
    );

    await play('the customer grants the guest customer the request "h"');

    expect(executionLog.snapshotScopedActs()[0]?.actor).toBe('customer');
  });
});

describe('an incomplete declaration is an error', () => {
  describe('when the steps load', () => {
    it('refuses a scope operation that names no scope', () => {
      const { ops } = operations();
      expect(() => ops.ResourceInScope('a request {hash:resource}')).toThrow(/names no scope/);
      expect(() => ops.ActorHasAccessToScope('the {customer} has access', () => undefined)).toThrow(/names no scope/);
    });

    it('refuses two scopes in a phrase, placeholders or label', () => {
      const { ops } = operations();
      expect(() => ops.ResourceInScope('{hash:resource} on {order:scope}', 'an account')).toThrow(/names 2 scopes/);
      expect(() => ops.ResourceInScope('{hash:resource} on {order:scope} in {country:scope}')).toThrow(/names 2 scopes/);
    });

    it('refuses a scope or a resource where no operation reads it', () => {
      const { ops } = operations();
      expect(() => ops.ActorPerforms('the {customer} opens order {order:scope}', () => undefined)).toThrow(/\{x:scope\} placeholder only means/);
      expect(() => ops.ActorHasRoles('the {customer} acts on {hash:resource}', ['buyer'], () => undefined)).toThrow(/\{x:resource\} placeholder only means/);
    });

    it('refuses a ResourceInScope that does not name the system it prepares', () => {
      const { ops } = operations();
      expect(() => ops.ResourceInScope('a request {hash:resource} on order {order:scope}').applyIn('requests', () => undefined)).toThrow(
        /The first argument of ResourceInScope\(…\)\.applyIn is the system the resource is created in/,
      );
    });

    it('refuses a ResourceInScope that writes its system in 2nd position, and points to .applyIn', () => {
      const { ops } = operations();
      const remedy = /names its systems by \.applyIn: Given\.ResourceInScope\('…', scope\?\)\.applyIn\(system, \(system, \{ … \}\) => …\)/;
      expect(() => ops.ResourceInScope('a request {hash:resource} on order {order:scope}', requests, () => undefined)).toThrow(remedy);
      expect(() => ops.ResourceInScope('the requests of another account', requests, 'another account', () => undefined)).toThrow(remedy);
    });
  });

  describe('when the step runs', () => {
    it('refuses a ResourceInScope that declares no resource', async () => {
      const { ops, play } = operations();
      ops.ResourceInScope('the requests of another account', 'another account').applyIn(requests, () => undefined);

      await expect(play('the requests of another account')).rejects.toThrow(/declares no resource/);
    });

    it('refuses identifiers that are not non-empty strings', async () => {
      const { ops, play } = operations();
      ops.ResourceInScope('the requests of another account', 'another account').applyIn(requests, () => ['r-1', '']);

      await expect(play('the requests of another account')).rejects.toThrow(/a list of non-empty strings/);
    });

    it('refuses resources designated twice, by placeholder and by the callback', async () => {
      const { ops, play } = operations();
      ops.ResourceInScope('the request {hash:resource} of another account', 'another account').applyIn(requests, () => ['r-1']);

      await expect(play('the request "h" of another account')).rejects.toThrow(/designates its resources twice/);
    });

    it('accepts a callback that returns what its insert returned, besides a placeholder', async () => {
      const { ops, play } = operations();
      ops.ResourceInScope('the request {hash:resource} of another account', 'another account').applyIn(requests, () => ({ insertId: 3 }));

      await expect(play('the request "h" of another account')).resolves.toBeUndefined();
    });
  });
});

describe('what the response to an act told', () => {
  const answering = (body: unknown) => useHttp({ send: async () => ({ status: 200, headers: {}, body }) });
  const showOrder = () =>
    UseCases.create({
      description: 'Show an order',
      http: {
        route: { method: 'GET', path: '/orders/:id' },
        access: 'authenticated',
        exec: (http, { id }: { id: string }) => http.call({ params: { id } }),
      },
    });
  const showPagedOrders = () =>
    UseCases.create({
      description: 'Show the orders of a page',
      http: {
        route: { method: 'GET', path: '/orders/:id' },
        access: 'authenticated',
        exec: (http, { id }: { id: string }) => http.call<{ results: unknown[]; size: number }>({ params: { id } }),
        emptyWhen: (body) => body.results.length === 0,
      },
    });

  afterEach(() => forgetHttp());

  async function actOn(useCase: UseCase<{ id: string }, unknown>): Promise<boolean | undefined> {
    const { ops, play } = operations();
    ops.ActorPerforms('the {customer} opens {hash:resource}', ({ customer, hash }: { customer: Actor; hash: string }) => customer.performs(useCase, { id: hash }));
    await play('the customer opens "order-1"');
    return executionLog.snapshotScopedActs()[0]?.emptyResponse;
  }

  it('records that the response held nothing, never the body itself', async () => {
    answering(null);

    expect(await actOn(showOrder())).toBe(true);
    expect(executionLog.snapshotScopedActs()[0]).not.toHaveProperty('body');
  });

  it('records that the response held something', async () => {
    answering({ id: 'order-1' });

    expect(await actOn(showOrder())).toBe(false);
  });

  it('reads an empty response by the rule the use case gives, in place of the default one', async () => {
    answering({ results: [], size: 0 });

    expect(await actOn(showOrder())).toBe(false);
    executionLog.reset();
    expect(await actOn(showPagedOrders())).toBe(true);
  });

  it('reads the rule of the trigger played, for a use case several endpoints serve', async () => {
    answering({ results: [], size: 0 });
    const listOrders = UseCases.create({
      description: 'List the orders',
      http: {
        paged: {
          route: { method: 'GET', path: '/orders' },
          access: 'authenticated',
          exec: (http, _input: { id: string }) => http.call<{ results: unknown[] }>(),
          emptyWhen: (body) => body.results.length === 0,
        },
      },
    });

    expect(await actOn(listOrders.by('paged'))).toBe(true);
  });

  it('records nothing of a response without a body: a transport may have dropped one the service sent', async () => {
    answering(undefined);

    expect(await actOn(showOrder())).toBeUndefined();
    executionLog.reset();
    expect(await actOn(showPagedOrders())).toBeUndefined();
  });

  it('records nothing of the response when the act returned no HTTP response', async () => {
    expect(await actOn(approve as unknown as UseCase<{ id: string }, unknown>)).toBeUndefined();
  });
});
