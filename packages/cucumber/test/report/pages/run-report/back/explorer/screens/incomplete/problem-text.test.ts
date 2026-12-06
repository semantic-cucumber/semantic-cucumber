import { describe, expect, it } from 'vitest';
import { problemTextOf, problemWaysOf } from '../../../../../../../../src/report/pages/run-report/back/explorer/screens/incomplete/incomplete-list';

describe('what the list of incomplete scenarios says of a problem', () => {
  it('says of an effect a Then only read as it stands which step read it and the verb that checks the write', () => {
    expect(problemTextOf({ kind: 'unassertedEffect', line: 6, text: 'the browser keeps the lamp', detail: 'storage:shop.cart', verb: 'changedIn' })).toEqual({
      key: 'incomplete.readAsState',
      params: { detail: 'storage:shop.cart', step: 'the browser keeps the lamp', verb: 'changedIn' },
    });
  });

  it('says it as a guess when the Then read the system whole', () => {
    expect(problemTextOf({ kind: 'unassertedEffect', line: 9, text: 'the order is kept', detail: 'db:orders.orders', verb: 'createdIn', guessed: true })).toEqual({
      key: 'incomplete.readAsStateGuessed',
      params: { detail: 'db:orders.orders', step: 'the order is kept', verb: 'createdIn' },
    });
  });

  it('names the effect alone when no Then read it', () => {
    expect(problemTextOf({ kind: 'unassertedEffect', line: 5, detail: 'storage:shop.cart' })).toBe('storage:shop.cart');
  });

  it('names the query called without a mock, no step having posed it', () => {
    expect(problemTextOf({ kind: 'unmockedQuery', line: 3, detail: 'catalog:products:readProduct' })).toBe('catalog:products:readProduct');
  });

  it('names after a problem the ways of doing it showed in, when another way of the scenario did not show it', () => {
    expect(problemWaysOf({ kind: 'uncalledMock', line: 3, detail: 'catalog:products:read', ways: ['the Cart tab'] })).toBe('(via the Cart tab)');
    expect(problemWaysOf({ kind: 'uncalledMock', line: 3, detail: 'catalog:products:read' })).toBeUndefined();
  });

  it('names no way it cannot name: a default way without a name is left out of the brackets', () => {
    expect(problemWaysOf({ kind: 'uncalledMock', line: 3, detail: 'catalog:products:read', ways: [''] })).toBeUndefined();
  });
});
