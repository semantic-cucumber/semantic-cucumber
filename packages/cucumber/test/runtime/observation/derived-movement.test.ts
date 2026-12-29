import { describe, expect, it } from 'vitest';
import { derived } from '@semantic-cucumber/system';
import { projectMovement } from '../../../src/runtime/observation/execution-log';
import type { AnyObservable } from '../../../src/runtime/observation/observation';

const slice = { name: 'cache:quotes.quotes.created', form: 'state', mark: async () => 0, since: async () => [] } as unknown as AnyObservable;

describe('what moved on a derived slice', () => {
  it('is kept under the system key of the slice it reads, its own label shown', () => {
    const amounts = derived(derived(slice, 'kept', (rows) => rows), 'amounts', (rows) => rows);

    const [effect] = projectMovement({ system: amounts as unknown as AnyObservable, delta: [{ quoteId: 'q-1' }] });

    expect([effect?.system, effect?.systemKey]).toEqual(['cache:quotes.quotes.created.kept.amounts', 'cache:quotes.quotes.created']);
  });
});
