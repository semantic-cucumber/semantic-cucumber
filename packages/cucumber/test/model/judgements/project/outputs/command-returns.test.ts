import { describe, expect, it } from 'vitest';
import { answeredFromOutputsOf, inputsLeftOf, isInputDown, readsCall, returnsOf } from '../../../../../src/model/judgements/project/outputs/command-returns';

const reservation = { system: 'inventory:reservations', ops: ['Reserve the stock', 'Read the stock'], kinds: { 'Reserve the stock': 'command', 'Read the stock': 'query' } } as const;
const catalog = { system: 'catalog:products', ops: ['Read a product'], kinds: { 'Read a product': 'query' } } as const;
const reserved = { system: 'inventory:reservations', family: 'partner' };
const exchange = { samples: ['not json', '{"responseStatus":409}'] };
const never = () => false;

describe('the commands a scenario stubs', () => {
  it('come back from their output when an output shows their system', () => {
    expect([...answeredFromOutputsOf([reservation, catalog], [reserved])]).toEqual(['inventory:reservations']);
  });

  it('stay among the inputs when no output shows their system', () => {
    expect([...answeredFromOutputsOf([reservation], [{ system: 'mail:outbox' }])]).toEqual([]);
  });

  it('leave a system among the inputs for its queries only', () => {
    expect(inputsLeftOf([reservation, catalog], new Set(['inventory:reservations']))).toEqual([{ ...reservation, ops: ['Read the stock'] }, catalog]);
  });

  it('take their system out of the inputs when it is only commanded', () => {
    const commanded = { system: 'inventory:reservations', ops: ['Reserve the stock'], kinds: { 'Reserve the stock': 'command' } } as const;

    expect(inputsLeftOf([commanded], new Set(['inventory:reservations']))).toEqual([]);
  });
});

describe('what comes back from an output', () => {
  it('carries the status the run saw and the exchanges captured', () => {
    expect(returnsOf([reserved], new Set(['inventory:reservations']), never, () => [exchange])).toEqual([{ system: 'inventory:reservations', status: 409, down: false, payloads: [exchange] }]);
  });

  it('has no status without a run', () => {
    expect(returnsOf([reserved], new Set(['inventory:reservations']), never, () => [])).toEqual([{ system: 'inventory:reservations', down: false, payloads: [] }]);
  });

  it('comes back once for two outputs of one system and key', () => {
    expect(returnsOf([reserved, reserved], new Set(['inventory:reservations']), never, () => [])).toHaveLength(1);
  });

  it('comes back from each key of one system', () => {
    const keyed = [{ ...reserved, key: 'inventory:reservations:reserve' }, { ...reserved, key: 'inventory:reservations:release' }];

    expect(returnsOf(keyed, new Set(['inventory:reservations']), never, () => []).map((back) => back.key)).toEqual(['inventory:reservations:reserve', 'inventory:reservations:release']);
  });

  it('comes back down from an external API put down, whatever its inputs', () => {
    expect(returnsOf([reserved], new Set(), () => true, () => [])).toEqual([{ system: 'inventory:reservations', down: true, payloads: [] }]);
  });

  it('does not come back from another family put down', () => {
    expect(returnsOf([{ system: 'mail:outbox', family: 'mail' }], new Set(), () => true, () => [])).toEqual([]);
  });
});

describe('a call of the run, hung on an input', () => {
  const orders = { system: 'orders', ops: ['List my orders'], kinds: { 'List my orders': 'query' }, keys: { 'List my orders': 'orders:myOrders' } } as const;

  it('is a query of the system of the input, whether the input names it or not', () => {
    expect(readsCall(orders, { system: 'orders:myOrders', kind: 'query' })).toBe(true);
    expect(readsCall(orders, { system: 'orders:orderById', kind: 'query' })).toBe(true);
    expect(readsCall(orders, { system: 'catalog:productBySku', kind: 'query' })).toBe(false);
  });

  it('is never a command the input does not keep: it stands among the outputs', () => {
    expect(readsCall(orders, { system: 'orders:hideOrder', kind: 'command' })).toBe(false);
  });

  it('is a command the input keeps, whose answer the use case reads', () => {
    const answering = { system: 'orders', ops: ['Place an order'], kinds: { 'Place an order': 'command' }, keys: { 'Place an order': 'orders:placeOrder' } } as const;

    expect(readsCall(answering, { system: 'orders:placeOrder', kind: 'command' })).toBe(true);
  });

  it('is any call of the system when the input knows no key, as a database or a whole system', () => {
    expect(readsCall({ system: 'orders' }, { system: 'orders:hideOrder', kind: 'command' })).toBe(true);
  });
});

describe('an input put down', () => {
  it('is one that keeps an operation put down', () => {
    expect(isInputDown({ system: 'orders', ops: ['Read an order'], downOps: ['Read an order'] })).toBe(true);
  });

  it('is not one whose only operation put down left for the outputs', () => {
    const cancelling = { system: 'orders', ops: ['Read an order', 'Cancel an order'], kinds: { 'Read an order': 'query', 'Cancel an order': 'command' }, downOps: ['Cancel an order'] } as const;
    const [left] = inputsLeftOf([cancelling], new Set(['orders']));

    expect(isInputDown(cancelling)).toBe(true);
    expect(left === undefined ? undefined : isInputDown(left)).toBe(false);
  });

  it('is not one no operation of which is put down', () => {
    expect(isInputDown({ system: 'orders', ops: ['Read an order'] })).toBe(false);
  });
});
