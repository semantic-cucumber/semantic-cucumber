import { describe, expect, it } from 'vitest';
import { rowPlaces } from '../../../../../../src/model/judgements/project/coverage/placement/row-places';

const copy = (extra: Record<string, unknown> = {}) => ({ role: 'button', structure: 'li>button#0', chain: 'ul.li.box', rows: [1], ...extra });

describe('the places of the rows a page proved', () => {
  it('give a copy its place in the row, the depths of the rows designating nothing', () => {
    const placeOf = rowPlaces([{ page: '/cart', elements: [copy({ cells: [1, 2] }), copy({ cells: [1, 2] })] }]);
    expect(placeOf('/cart', copy())).toBe('li>button#0@2:box');
  });

  it('give no place in a row to an element of a page that proved none', () => {
    const placeOf = rowPlaces([{ page: '/cart', elements: [copy()] }]);
    expect(placeOf('/orders', copy())).toBeUndefined();
  });

  it('give none to an entry of a menu, nor to the value of a choice', () => {
    const placeOf = rowPlaces([{ page: '/cart', elements: [copy()] }]);
    expect(placeOf('/cart', copy({ entry: true }))).toBeUndefined();
    expect(placeOf('/cart', copy({ choiceOf: 'delivery' }))).toBeUndefined();
  });
});
