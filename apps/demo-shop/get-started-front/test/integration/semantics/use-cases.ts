import { UseCases } from '@semantic-cucumber/cucumber';

import { CartPage } from './pages/cart.page';
import { ProductsPage } from './pages/products.page';

export const browseCatalog = UseCases.create({
  description: 'Browse the catalog',
  ui: {
    access: 'public',
    exec: async (actor) => {
      await actor.open(ProductsPage);
    },
  },
});

export const openCart = UseCases.create({
  description: 'Open the cart',
  ui: {
    access: 'authenticated',
    exec: async (actor) => {
      await actor.open(CartPage);
    },
  },
});
