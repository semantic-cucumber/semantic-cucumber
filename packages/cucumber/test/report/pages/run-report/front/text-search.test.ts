import { describe, expect, it } from 'vitest';
import { textMatches } from '../../../../../src/report/pages/run-report/front/text-search';

describe('the search of a list', () => {
  it('finds an item whatever the case and the accents', () => {
    expect(textMatches('panier', ['Ajouter au Panier'])).toBe(true);
    expect(textMatches('reserve', ['Le stock est réservé'])).toBe(true);
  });

  it('wants every word typed, each in any field', () => {
    expect(textMatches('panier vide', ['Le panier', 'cart/empty-cart.feature', 'reste vide'])).toBe(true);
    expect(textMatches('panier plein', ['Le panier reste vide'])).toBe(false);
  });

  it('finds everything when nothing is typed, and skips the fields an item lacks', () => {
    expect(textMatches('  ', ['anything'])).toBe(true);
    expect(textMatches('cart', [undefined, 'cart.feature'])).toBe(true);
  });
});
