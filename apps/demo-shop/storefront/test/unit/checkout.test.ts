import { describe, expect, it } from 'vitest';
import { checkoutFailureMessage, placeEachLine } from '../../common/src/checkout';

const lamp = { sku: 'desk-lamp', name: 'Desk lamp', price: 2400, quantity: 2 };
const chair = { sku: 'office-chair', name: 'Office chair', price: 15000, quantity: 1 };

describe('a cart placed as orders', () => {
  it('places one order per line, with its quantity', async () => {
    const asked: string[] = [];
    const outcome = await placeEachLine([lamp, chair], async (sku, quantity) => {
      asked.push(`${sku}×${quantity}`);
      return { ok: true, status: 201, body: { id: `o-${sku}`, status: 'CONFIRMED' } };
    });
    expect(asked).toEqual(['desk-lamp×2', 'office-chair×1']);
    expect(outcome.placed.map((placed) => placed.order.id)).toEqual(['o-desk-lamp', 'o-office-chair']);
    expect(outcome.failure).toBeUndefined();
  });

  it('stops at the first refusal and keeps what was placed', async () => {
    const outcome = await placeEachLine([lamp, chair], async (sku) =>
      sku === 'desk-lamp' ? { ok: true, status: 201, body: { id: 'o-1', status: 'CONFIRMED' } } : { ok: false, status: 422, error: 'not sold' },
    );
    expect(outcome.placed.map((placed) => placed.line.sku)).toEqual(['desk-lamp']);
    expect(outcome.failure).toEqual({ line: chair, status: 422, error: 'not sold' });
  });

  it('names a product no longer sold, and asks to try again otherwise', () => {
    expect(checkoutFailureMessage({ line: chair, status: 422, error: '' })).toBe('Office chair is no longer on sale');
    expect(checkoutFailureMessage({ line: chair, status: 503, error: '' })).toBe('The order could not be placed, try again');
  });
});
