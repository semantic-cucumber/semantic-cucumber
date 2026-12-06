import { describe, expect, it } from 'vitest';
import { refusalFor } from '../../common/src/access';

const customer = { email: 'alice@demo-shop.test', kind: 'customer' };
const merchandiser = { email: 'mia@demo-shop.test', kind: 'merchandiser' };

describe('who may open a screen', () => {
  it('lets anyone open a public screen', () => {
    expect(refusalFor('everyone', null)).toBeNull();
  });

  it('sends a visitor to sign in before a reserved screen', () => {
    expect(refusalFor('signed-in', null)).toBe('/unauthorized');
    expect(refusalFor('merchandisers', null)).toBe('/unauthorized');
  });

  it('lets any signed-in person open a reserved screen', () => {
    expect(refusalFor('signed-in', customer)).toBeNull();
    expect(refusalFor('signed-in', merchandiser)).toBeNull();
  });

  it('denies catalog management to a customer, and opens it to a merchandiser', () => {
    expect(refusalFor('merchandisers', customer)).toBe('/forbidden');
    expect(refusalFor('merchandisers', merchandiser)).toBeNull();
  });
});
