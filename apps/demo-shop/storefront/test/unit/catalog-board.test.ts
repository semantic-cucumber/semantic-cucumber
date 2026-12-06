import { describe, expect, it } from 'vitest';
import { centsFromEuros, eurosFromCents, moveTowards, statusLabel, withProduct } from '../../common/src/catalog-board';

const lamp = { sku: 'desk-lamp', name: 'Desk lamp', category: 'lamps', price: 2400, status: 'ON_SALE' as const };

describe('moving a product on the board', () => {
  it('publishes what goes on sale and withdraws what goes out', () => {
    expect(moveTowards('DRAFT', 'ON_SALE')).toBe('publish');
    expect(moveTowards('WITHDRAWN', 'ON_SALE')).toBe('publish');
    expect(moveTowards('ON_SALE', 'WITHDRAWN')).toBe('withdraw');
    expect(moveTowards('DRAFT', 'WITHDRAWN')).toBe('withdraw');
  });

  it('asks nothing when the product stays in its column', () => {
    expect(moveTowards('ON_SALE', 'ON_SALE')).toBe('none');
  });

  it('refuses to send a product back to draft', () => {
    expect(moveTowards('ON_SALE', 'DRAFT')).toBe('refused');
  });

  it('names each column', () => {
    expect(statusLabel('ON_SALE')).toBe('On sale');
    expect(statusLabel('DRAFT')).toBe('Draft');
  });
});

describe('the cards of the board', () => {
  it('replaces the card catalog answered about', () => {
    expect(withProduct([lamp], { ...lamp, status: 'WITHDRAWN' })).toEqual([{ ...lamp, status: 'WITHDRAWN' }]);
  });

  it('adds a card for a new product', () => {
    const chair = { ...lamp, sku: 'office-chair', name: 'Office chair' };
    expect(withProduct([lamp], chair)).toEqual([lamp, chair]);
  });
});

describe('a price typed in euros', () => {
  it('becomes cents', () => {
    expect(centsFromEuros('21.50')).toBe(2150);
    expect(centsFromEuros('21,5')).toBe(2150);
    expect(centsFromEuros(' 30 ')).toBe(3000);
    expect(centsFromEuros('0.05')).toBe(5);
  });

  it('is no price when it is not a number of euros', () => {
    expect(centsFromEuros('')).toBeNull();
    expect(centsFromEuros('abc')).toBeNull();
    expect(centsFromEuros('1.234')).toBeNull();
    expect(centsFromEuros('-3')).toBeNull();
  });

  it('is shown back in euros to be edited', () => {
    expect(eurosFromCents(2150)).toBe('21.50');
    expect(eurosFromCents(5)).toBe('0.05');
  });
});
