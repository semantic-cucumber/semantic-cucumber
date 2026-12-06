import { describe, expect, it } from 'vitest';
import { addToCart, cartItemOf, cartTotal, changeQuantity, lineTotal, moveLine, readCart, removeFromCart, writeCart } from '../../common/src/cart';

const lamp = { sku: 'desk-lamp', name: 'Desk lamp', price: 2400 };
const chair = { sku: 'office-chair', name: 'Office chair', price: 15000 };

describe('the cart', () => {
  it('puts a new product in with a quantity of one', () => {
    expect(addToCart([], lamp)).toEqual([{ ...lamp, quantity: 1 }]);
  });

  it('adds one more of a product already in', () => {
    expect(addToCart([{ ...lamp, quantity: 2 }], lamp)).toEqual([{ ...lamp, quantity: 3 }]);
  });

  it('changes the quantity of one line only', () => {
    const lines = [{ ...lamp, quantity: 1 }, { ...chair, quantity: 1 }];
    expect(changeQuantity(lines, 'desk-lamp', 4)).toEqual([{ ...lamp, quantity: 4 }, { ...chair, quantity: 1 }]);
  });

  it('removes a line whose quantity falls under one', () => {
    expect(changeQuantity([{ ...lamp, quantity: 1 }], 'desk-lamp', 0)).toEqual([]);
  });

  it('removes a line', () => {
    expect(removeFromCart([{ ...lamp, quantity: 1 }, { ...chair, quantity: 1 }], 'desk-lamp')).toEqual([{ ...chair, quantity: 1 }]);
  });

  it('totals each line and the whole cart', () => {
    const lines = [{ ...lamp, quantity: 2 }, { ...chair, quantity: 1 }];
    expect(lineTotal(lines[0]!)).toBe(4800);
    expect(cartTotal(lines)).toBe(19800);
    expect(cartTotal([])).toBe(0);
  });
});

describe('the cart kept in the browser', () => {
  it('reads back what was written', () => {
    const lines = [{ ...lamp, quantity: 2 }];
    expect(readCart(writeCart(lines))).toEqual(lines);
  });

  it('is empty when nothing was stored, or nothing readable', () => {
    expect(readCart(null)).toEqual([]);
    expect(readCart('not json')).toEqual([]);
    expect(readCart('{"sku":"x"}')).toEqual([]);
  });

  it('keeps the photo of a line', () => {
    const lines = [{ ...lamp, image: '/assets/products/desk-lamp.webp', quantity: 1 }];
    expect(readCart(writeCart(lines))).toEqual(lines);
  });

  it('drops the lines it cannot trust', () => {
    expect(readCart(JSON.stringify([{ ...lamp, quantity: 1 }, { sku: 'x', quantity: 0 }, { ...chair, price: 1.5, quantity: 1 }]))).toEqual([
      { ...lamp, quantity: 1 },
    ]);
    expect(readCart(JSON.stringify([{ ...lamp, image: 7, quantity: 1 }]))).toEqual([]);
  });
});

describe('what the cart keeps of a product', () => {
  it('is its name, its price and its photo, not its category', () => {
    expect(cartItemOf({ ...lamp, category: 'lamps', image: '/assets/products/desk-lamp.webp' })).toEqual({ ...lamp, image: '/assets/products/desk-lamp.webp' });
  });

  it('has no photo when the product has none', () => {
    expect(cartItemOf({ ...lamp, category: 'lamps' })).toEqual(lamp);
  });
});

describe('moving a line between the cart and maybe later', () => {
  it('takes it out of one list and puts it in the other, with its quantity', () => {
    const moved = moveLine([{ ...lamp, quantity: 2 }, { ...chair, quantity: 1 }], [], 'desk-lamp');
    expect(moved).toEqual({ from: [{ ...chair, quantity: 1 }], to: [{ ...lamp, quantity: 2 }] });
  });

  it('adds the quantities when the other list holds the product already', () => {
    const moved = moveLine([{ ...lamp, quantity: 2 }], [{ ...lamp, quantity: 1 }], 'desk-lamp');
    expect(moved).toEqual({ from: [], to: [{ ...lamp, quantity: 3 }] });
  });

  it('moves nothing when the first list does not hold the product', () => {
    const moved = moveLine([{ ...chair, quantity: 1 }], [{ ...lamp, quantity: 1 }], 'desk-lamp');
    expect(moved).toEqual({ from: [{ ...chair, quantity: 1 }], to: [{ ...lamp, quantity: 1 }] });
  });
});
