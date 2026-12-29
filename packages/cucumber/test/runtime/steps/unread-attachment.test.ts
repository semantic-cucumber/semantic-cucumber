import { afterEach, describe, expect, it } from 'vitest';
import type { SemanticOperation } from '../../../src/vocabulary/steps/convention';
import { Actor } from '../../../src/runtime/actors/actor';
import { actorsOf } from '../../../src/runtime/actors/actor-parameter';
import { expectedRefusals, forgetRefusals } from '../../../src/runtime/front/access-denied';
import { withOperations } from '../../../src/runtime/steps/semantic-operations';
import { dataTable, stepHarness } from './play-step';
import { builtByLibrary } from '../../built-by-library';

class Customer extends Actor {}

function operations() {
  const harness = stepHarness({ actors: { customer: Customer } });
  const ops = withOperations(harness.define, { phrases: harness.phrases }) as unknown as Record<SemanticOperation, (...args: any[]) => any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const world = {};
  actorsOf(world, harness.actorTypes).create('Ada', harness.actorTypes.get('customer')!);
  return { ...harness, ops, world };
}

const orders = dataTable([{ id: '42' }]);
const db = builtByLibrary({ name: 'db' });

afterEach(() => forgetRefusals());

describe('a DataTable or a DocString of a step', () => {
  it('is refused when the callback does not read it', async () => {
    const { ops, play, world } = operations();
    ops.ActorHasAccessToScope('{customer} manages the shops:', 'Shops', () => undefined);

    await expect(play('Ada manages the shops:', orders, world)).rejects.toThrow(
      "Step.ActorHasAccessToScope('{customer} manages the shops:') is played with a DataTable, but no callback reads it, so nothing is compared with it. " +
        'If this operation takes a callback, read it there, as (…, { table }) => …. Otherwise remove it from the step.',
    );
  });

  it('is refused when no callback could read it', async () => {
    const { ops, play, world } = operations();
    ops.ActorSignedIn('{customer} is signed in:');

    await expect(play('Ada is signed in:', 'a note', world)).rejects.toThrow(/is played with a DocString, but no callback reads it/);
  });

  it('is accepted when one callback of a fact reads it', async () => {
    const { ops, play, world } = operations();
    ops.State('the orders exist:')
      .applyIn(db, () => undefined)
      .applyIn(builtByLibrary({ name: 'cache' }), (_cache: unknown, { table }: { table: unknown }) => table);

    await expect(play('the orders exist:', orders, world)).resolves.toBeUndefined();
  });

  it('is refused when no callback of a fact reads it', async () => {
    const { ops, play, world } = operations();
    ops.State('the orders exist:').applyIn(db, () => undefined);

    await expect(play('the orders exist:', orders, world)).rejects.toThrow(/no callback reads it/);
  });

  it('is not asked of a When an access refusal stopped before it', async () => {
    const { ops, play, world } = operations();
    ops.ActorPerforms('{customer} orders:', (_arguments: unknown) => undefined);
    expectedRefusals.declare('refused', { form: 'notifiedBy', notifier: {} as never });
    expectedRefusals.enter(['refused'], () => true);
    expectedRefusals.swallows(new Error('the button is missing'));

    await expect(play('Ada orders:', orders, world)).resolves.toBeUndefined();
  });

  it('is not asked of a When that the awaited refusal ends before it was read', async () => {
    const { ops, play, world } = operations();
    ops.ActorPerforms('{customer} orders:', () => {
      throw new Error('the button is missing');
    });
    expectedRefusals.declare('refused', { form: 'notifiedBy', notifier: {} as never });
    expectedRefusals.enter(['refused'], () => true);

    await expect(play('Ada orders:', orders, world)).resolves.toBeUndefined();
  });

  it('is left alone on a pending step', async () => {
    const { ops, play, world } = operations();
    ops.ActorHasAccessToScope('{customer} audits the shops:', 'Shops', () => 'pending');

    await expect(play('Ada audits the shops:', orders, world)).resolves.toBe('pending');
  });
});
