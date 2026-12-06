import { describe, expect, it } from 'vitest';
import { useCaseNameOf } from '../../../src/authoring/planning/use-case-name';

describe('the name a use case takes from its description', () => {
  it('puts the words in camelCase', () => {
    expect(useCaseNameOf('Place an order')).toBe('placeOrder');
  });

  it('leaves out the articles of an English description', () => {
    expect(useCaseNameOf('List the orders of the customer')).toBe('listOrdersCustomer');
  });

  it('leaves out the articles of a French description, and its accents', () => {
    expect(useCaseNameOf('Passer une commande')).toBe('passerCommande');
    expect(useCaseNameOf('Lister les articles épuisés')).toBe('listerArticlesEpuises');
  });

  it('leaves out an elided article', () => {
    expect(useCaseNameOf("Créer l'expédition d’un client")).toBe('creerExpeditionClient');
  });

  it('keeps the words that carry the meaning, prepositions included', () => {
    expect(useCaseNameOf('Add a product to a cart')).toBe('addProductToCart');
  });

  it('keeps a word already in capitals as one word', () => {
    expect(useCaseNameOf('Export the orders as CSV')).toBe('exportOrdersAsCsv');
  });

  it('proposes nothing when no word is left', () => {
    expect(useCaseNameOf('the')).toBe('');
    expect(useCaseNameOf('  ')).toBe('');
  });

  it('proposes nothing that does not start with a letter', () => {
    expect(useCaseNameOf('2 factor sign-in')).toBe('factorSignIn');
  });
});
