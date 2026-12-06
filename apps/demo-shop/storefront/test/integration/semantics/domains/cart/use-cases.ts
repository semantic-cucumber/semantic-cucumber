import { UI, UseCases } from '@semantic-cucumber/cucumber';
import type { Actor } from '@semantic-cucumber/cucumber';

import { CartPage } from '../../pages/cart.page';
import { CatalogPage } from '../../pages/catalog.page';
import { ProductPage } from '../../pages/product.page';

const lineNamed = (name: string) => UI.by.role('listitem', { name });

// Anyone may fill a cart: a visitor adds to it before signing in.
export const addToCart = UseCases.create({
  description: 'Add a product to the cart',
  ui: {
    fromCatalog: {
      access: 'public',
      exec: async (shopper: Actor, { name }: { name: string }) => {
        await shopper.open(CatalogPage);
        await shopper.click(UI.by.role('button', { name: `Add ${name} to cart` }));
      },
    },
    fromProduct: {
      access: 'public',
      exec: async (shopper: Actor, { sku }: { sku: string }) => {
        await shopper.open(ProductPage, { sku });
        await shopper.click(ProductPage.addToCart);
      },
    },
  },
});

export const increaseQuantity = UseCases.create({
  description: 'Increase the quantity of a line',
  ui: {
    access: 'authenticated',
    exec: async (customer, { name }: { name: string }) => {
      await customer.open(CartPage);
      await customer.click(UI.by.role('button', { name: `Increase ${name}` }));
    },
  },
});

export const removeFromCart = UseCases.create({
  description: 'Remove a line from the cart',
  ui: {
    access: 'authenticated',
    exec: async (customer, { name }: { name: string }) => {
      await customer.open(CartPage);
      await customer.click(UI.by.role('button', { name: `Remove ${name}` }));
    },
  },
});

// Two ways for one intention: a drag for the mouse, a button for whoever uses a keyboard.
export const setAsideForLater = UseCases.create({
  description: 'Set a line aside for later',
  ui: {
    byDragging: {
      access: 'authenticated',
      exec: async (customer, { name }: { name: string }) => {
        await customer.open(CartPage);
        await customer.dragTo(lineNamed(name), CartPage.laterZone);
      },
    },
    byButton: {
      access: 'authenticated',
      exec: async (customer, { name }: { name: string }) => {
        await customer.open(CartPage);
        await customer.click(UI.by.role('button', { name: `Save ${name} for later` }));
      },
    },
  },
});

export const putBackInCart = UseCases.create({
  description: 'Put a line set aside back in the cart',
  ui: {
    byDragging: {
      access: 'authenticated',
      exec: async (customer, { name }: { name: string }) => {
        await customer.open(CartPage);
        await customer.dragTo(lineNamed(name), CartPage.cartZone);
      },
    },
    byButton: {
      access: 'authenticated',
      exec: async (customer, { name }: { name: string }) => {
        await customer.open(CartPage);
        await customer.click(UI.by.role('button', { name: `Move ${name} to cart` }));
      },
    },
  },
});
