import { describe, expect, it } from 'vitest';
import { statesHolding } from '../../../src/runtime/observation/holding-states';
import type { AnyObservable } from '../../../src/runtime/observation/observation';
import { builtByLibrary } from '../../built-by-library';

const facet = (name: string): AnyObservable => builtByLibrary({ name, form: 'state', mark: async () => [], since: async () => [] });

const table = (name: string, facets: AnyObservable[]): AnyObservable =>
  (builtByLibrary({ name, form: 'state', mark: async () => [], since: async () => ({ byLeaf: {} }), leaves: facets })) as AnyObservable;

describe('the declared states holding a named facet', () => {
  const created = facet('db:orderHistory.orderHistory.created');
  const orderHistory = table('db:orderHistory.orderHistory', [created, facet('db:orderHistory.orderHistory.updated')]);
  const other = table('db:orderHistory.audit', [facet('db:orderHistory.audit.created')]);

  it('watches the table whose facet a phrase names', () => {
    expect(statesHolding([created], [orderHistory, other])).toEqual([orderHistory]);
  });

  it('adds nothing for a table a phrase already names whole', () => {
    expect(statesHolding([orderHistory], [orderHistory])).toEqual([]);
  });

  it('adds nothing when no phrase names a declared state', () => {
    expect(statesHolding([facet('mail:outbox')], [orderHistory, other])).toEqual([]);
  });
});
