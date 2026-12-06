import { describe, expect, it } from 'vitest';
import { phraseWithNamedParameters, readableLabel } from '../../../../src/report/ui/text/labels';
import { capitalizeFirst } from '../../../../src/support/text/capitalize-first';

describe('phraseWithNamedParameters (d17)', () => {
  it('names each parameter of a phrase without the braces of its expression, its type left out', () => {
    expect(phraseWithNamedParameters('a {customer} with access to the shop {shopId:string}')).toBe('a ‹customer› with access to the shop ‹shopId›');
  });

  it('leaves a phrase without parameter as it is', () => {
    expect(phraseWithNamedParameters('the shop of Lyon')).toBe('the shop of Lyon');
  });
});

describe('capitalizeFirst', () => {
  it('capitalises the first letter', () => {
    expect(capitalizeFirst('customer')).toBe('Customer');
  });

  it('leaves the rest of the text intact, case included', () => {
    expect(capitalizeFirst('order history')).toBe('Order history');
    expect(capitalizeFirst('a visitor from IP "203.0.113.9"')).toBe('A visitor from IP "203.0.113.9"');
  });

  it('copes with an empty string', () => {
    expect(capitalizeFirst('')).toBe('');
  });
});

describe('readableLabel', () => {
  it('splits camelCase and puts it in sentence case', () => {
    expect(readableLabel('stockAlerts')).toBe('Stock alerts');
    expect(readableLabel('orderShare')).toBe('Order share');
  });

  it('replaces snake_case and kebab-case separators with spaces', () => {
    expect(readableLabel('order_share')).toBe('Order share');
    expect(readableLabel('order-share')).toBe('Order share');
  });

  it('capitalises an identifier already in a single word', () => {
    expect(readableLabel('shipment')).toBe('Shipment');
  });

  it('collapses repeated separators', () => {
    expect(readableLabel('a__b--c')).toBe('A b c');
  });
});
