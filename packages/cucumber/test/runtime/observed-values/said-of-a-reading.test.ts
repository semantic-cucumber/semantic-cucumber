import { describe, expect, it } from 'vitest';
import { readOnlyView } from '../../../src/runtime/observed-values/read-only-view';
import { SaidOfAReading } from '../../../src/runtime/observed-values/said-of-a-reading';

function viewOf<T extends object>(data: T): T {
  return readOnlyView(data, { read: (key) => Reflect.get(data, key), name: () => 'the orders created' });
}

describe('what the checks of a step said of what it read', () => {
  it('is found under the reading when the check was handed a view of it', () => {
    const orders = [{ id: 'o-1' }];
    const said = new SaidOfAReading<string>();

    said.report(viewOf(orders), 'the first order');

    expect(said.of(orders)).toBe('the first order');
  });

  it('is taken once, so a later step reading the same delta says what it read itself', () => {
    const orders = [{ id: 'o-1' }];
    const said = new SaidOfAReading<string>();
    said.report(orders, 'the first order');

    expect(said.takenFrom(orders)).toBe('the first order');
    expect(said.takenFrom(orders)).toBeUndefined();
  });

  it('keeps nothing of a reading that is a plain value', () => {
    const said = new SaidOfAReading<string>();

    said.report(3, 'a count');

    expect(said.of(3)).toBeUndefined();
  });
});
