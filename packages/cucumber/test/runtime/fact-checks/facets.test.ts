import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { UseCase } from '../../../src/runtime/use-cases/use-case';
import { Actor } from '../../../src/runtime/actors/actor';
import type { SemanticOperation } from '../../../src/vocabulary/steps/convention';
import { EffectRegistry } from '../../../src/runtime/fact-checks/effects';
import { withOperations, type EffectDependencies } from '../../../src/runtime/steps/semantic-operations';
import { executionLog } from '../../../src/runtime/observation/execution-log';
import { beginScenarioTrace, endScenarioTrace } from '../../../src/model/scenario-trace';
import { dataTable, stepHarness } from '../steps/play-step';
import { builtByLibrary } from '../../built-by-library';

class Customer extends Actor {}

const sessionsDb = builtByLibrary({ name: 'db:shipping' });
const profiles = builtByLibrary({ name: 'customer-profiles' });
const approve = UseCase.define({ description: 'Approve a request', exec: async (_actor: Actor, _input: { target?: string }) => 'approved' });

type Operations = Record<SemanticOperation, (...args: any[]) => any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function operations(effects?: EffectDependencies) {
  const harness = stepHarness({ actors: { customer: Customer } });
  const ops = withOperations(harness.define, { phrases: harness.phrases, ...(effects === undefined ? {} : { effects }) }) as unknown as Operations;
  return { ...harness, ops };
}

function noObservation(): EffectDependencies {
  return { effects: new EffectRegistry(), observation: () => ({ noteRead: () => undefined }) as never };
}

beforeEach(() => {
  beginScenarioTrace(() => 'trace-1');
});
afterEach(() => {
  endScenarioTrace();
  executionLog.reset();
});

describe('a setup fact applied in several systems', () => {
  it('applies each facet in the order written, the system first and then what the Gherkin says', async () => {
    const { ops, play } = operations();
    const applied: unknown[][] = [];
    ops
      .State('a closed session {sessionId:string} on order {orderId:string}')
      .applyIn(sessionsDb, (...args: unknown[]) => applied.push(args))
      .applyIn(profiles, (...args: unknown[]) => applied.push(args));

    await play('a closed session "s-1" on order "order-9"');

    expect(applied).toEqual([
      [sessionsDb, { sessionId: 's-1', orderId: 'order-9' }],
      [profiles, { sessionId: 's-1', orderId: 'order-9' }],
    ]);
  });

  it('stops at the first facet that fails, before the next one builds on a fact half set', async () => {
    const { ops, play } = operations();
    const applied: string[] = [];
    ops
      .State('a closed session')
      .applyIn(sessionsDb, () => {
        throw new Error('seed refused');
      })
      .applyIn(profiles, () => applied.push('customers'));

    await expect(play('a closed session')).rejects.toThrow(/seed refused/);
    expect(applied).toEqual([]);
  });

  it('takes a facet written as a named function, reusable from one fact to another', async () => {
    const { ops, play } = operations();
    const seeded: string[] = [];
    const seedSession = (db: { name: string }, { sessionId }: { sessionId: string }) => seeded.push(`${db.name}:${sessionId}`);
    ops.State('a closed session {sessionId:string}').applyIn(sessionsDb, seedSession);
    ops.State('an open session {sessionId:string}').applyIn(sessionsDb, seedSession);

    await play('a closed session "s-1"', undefined, {}, 0);
    await play('an open session "s-2"', undefined, {}, 1);

    expect(seeded).toEqual(['db:shipping:s-1', 'db:shipping:s-2']);
  });

  it('mentions every system a fact applies in, so none passes for a system nothing looks at', () => {
    const effects = noObservation();
    const { ops } = operations(effects);
    ops.State('a closed session').applyIn(sessionsDb, () => undefined).applyIn(profiles, () => undefined);

    expect([...effects.effects.measured()]).toEqual(['db:shipping', 'customer-profiles']);
  });

  it('keeps .forLegacyScenarios chainable after the facets', () => {
    const { ops } = operations();
    const chain = ops.State('a closed session').applyIn(sessionsDb, () => undefined);

    expect(typeof chain.forLegacyScenarios).toBe('function');
  });

  it('gives Cucumber the phrase alone, the facets being for the library', () => {
    const { ops, registered } = operations();
    ops.State('a closed session').applyIn(sessionsDb, () => undefined);

    expect(registered[0]?.args).toHaveLength(2);
    expect(registered[0]?.args[0]).toBe('a closed session');
  });
});

describe('an ill-formed fact is refused', () => {
  it('refuses, before the first scenario, a fact applied nowhere', () => {
    const { ops, compile } = operations();
    ops.State('a closed session');

    expect(() => compile()).toThrow(/declares a fact and applies it nowhere/);
  });

  it('refuses, as the steps load, two facets in the same system', () => {
    const { ops } = operations();
    const chain = ops.State('a closed session').applyIn(sessionsDb, () => undefined);

    expect(() => chain.applyIn(sessionsDb, () => undefined)).toThrow(/applies twice in "db:shipping"/);
  });

  it('refuses a facet whose system is not one', () => {
    const { ops } = operations();
    expect(() => ops.State('a closed session').applyIn('db', () => undefined)).toThrow(/is the system whose state is set or checked/);
  });

  it('refuses a facet without callback', () => {
    const { ops } = operations();
    expect(() => ops.State('a closed session').applyIn(sessionsDb)).toThrow(/expects a callback/);
  });

  it('refuses a facet callback written for more arguments than it receives', () => {
    const { ops } = operations();
    expect(() => ops.State('a closed session').applyIn(sessionsDb, (_db: unknown, _named: unknown, _more: unknown) => undefined)).toThrow(
      /declares 3 arguments, and receives 2/,
    );
  });
});

describe('a resource placed in several systems', () => {
  it('places the identifiers the one designating facet returns, in the literal scope', async () => {
    const { ops, play } = operations();
    const world = {};
    ops
      .ResourceInScope('the following checkouts exist for another account', 'another account')
      .applyIn(sessionsDb, (_db: unknown, { table }: { table: ReturnType<typeof dataTable> }) => table.hashes().map((row) => row['orderId'] as string))
      .applyIn(profiles, () => ({ status: 200 }));
    ops.ActorPerforms('the {customer} opens order {order:resource}', ({ customer, order }: { customer: Actor; order: string }) =>
      customer.performs(approve, { target: order }),
    );

    await play('the following checkouts exist for another account', dataTable([{ orderId: 's-1' }]), world, 0);
    await play('the customer opens order "s-1"', undefined, world, 1);

    expect(executionLog.snapshotScopedActs()[0]?.targets).toEqual([{ resource: 's-1', scopes: ['another account'] }]);
  });

  it('places a {x:resource} in its {x:scope} once every facet applied', async () => {
    const { ops, play } = operations();
    const world = {};
    const applied: string[] = [];
    ops
      .ResourceInScope('a pending request {hash:resource} on order {order:scope}')
      .applyIn(sessionsDb, () => applied.push('db'))
      .applyIn(profiles, () => applied.push('customers'));
    ops.ActorPerforms('the {customer} approves {hash:resource}', ({ customer, hash }: { customer: Actor; hash: string }) =>
      customer.performs(approve, { target: hash }),
    );

    await play('a pending request "h-1" on order "order-1"', undefined, world, 0);
    await play('the customer approves "h-1"', undefined, world, 1);

    expect(applied).toEqual(['db', 'customers']);
    expect(executionLog.snapshotScopedActs()[0]?.targets).toEqual([{ resource: 'h-1', scopes: ['order-1'] }]);
  });

  it('refuses two facets that return identifiers: one fact designates its resources once', async () => {
    const { ops, play } = operations();
    ops
      .ResourceInScope('the requests of another account', 'another account')
      .applyIn(sessionsDb, () => ['r-1'])
      .applyIn(profiles, () => ['r-1']);

    await expect(play('the requests of another account')).rejects.toThrow(/two facets return identifiers \(db:shipping, customer-profiles\)/);
  });

  it('refuses a {x:resource} that a facet designates again', async () => {
    const { ops, play } = operations();
    ops
      .ResourceInScope('the request {hash:resource} of another account', 'another account')
      .applyIn(sessionsDb, () => undefined)
      .applyIn(profiles, () => ['r-1']);

    await expect(play('the request "r-1" of another account')).rejects.toThrow(/designates its resources twice/);
  });

  it('refuses a fact whose facets designate no resource', async () => {
    const { ops, play } = operations();
    ops
      .ResourceInScope('the requests of another account', 'another account')
      .applyIn(sessionsDb, () => undefined)
      .applyIn(profiles, () => undefined);

    await expect(play('the requests of another account')).rejects.toThrow(/declares no resource/);
  });

  it('still requires one scope', () => {
    const { ops } = operations();
    expect(() => ops.ResourceInScope('the requests')).toThrow(/names no scope/);
  });
});
