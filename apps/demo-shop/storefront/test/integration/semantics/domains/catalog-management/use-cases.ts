import { type UIActor, UI, UseCases } from '@semantic-cucumber/cucumber';

import { CatalogManagementPage } from '../../pages/catalog-management.page';

export interface NewProduct {
  readonly sku: string;
  readonly name: string;
  readonly price: string;
}

const onSale = (name: string) => UI.by.role('checkbox', { name: `On sale: ${name}` });

async function recordDraft(merchandiser: UIActor, { sku, name, price }: NewProduct): Promise<void> {
  await merchandiser.fill(CatalogManagementPage.sku, sku);
  await merchandiser.fill(CatalogManagementPage.name, name);
  await merchandiser.fill(CatalogManagementPage.price, price);
  await merchandiser.click(CatalogManagementPage.create);
}

export const createProduct = UseCases.create({
  description: 'Record a new product as a draft',
  ui: {
    access: 'restricted',
    exec: async (merchandiser, { product }: { product: NewProduct }) => {
      await merchandiser.open(CatalogManagementPage);
      await recordDraft(merchandiser, product);
    },
  },
});

// A draft lives on the board for the visit only, catalog listing what is on sale: the use case records it first.
export const putNewProductOnSale = UseCases.create({
  description: 'Put a new product on sale',
  ui: {
    access: 'restricted',
    exec: async (merchandiser, { product }: { product: NewProduct }) => {
      await merchandiser.open(CatalogManagementPage);
      await recordDraft(merchandiser, product);
      await merchandiser.check(onSale(product.name));
    },
  },
});

export const takeOffSale = UseCases.create({
  description: 'Take a product off sale',
  ui: {
    byDragging: {
      access: 'restricted',
      exec: async (merchandiser, { name }: { name: string }) => {
        await merchandiser.open(CatalogManagementPage);
        await merchandiser.dragTo(UI.by.role('button', { name: `Move ${name}` }), UI.by.testId('drop-WITHDRAWN'));
      },
    },
    byUnticking: {
      access: 'restricted',
      exec: async (merchandiser, { name }: { name: string }) => {
        await merchandiser.open(CatalogManagementPage);
        await merchandiser.uncheck(onSale(name));
      },
    },
  },
});

export const changePrice = UseCases.create({
  description: 'Change the price of a product',
  ui: {
    access: 'restricted',
    exec: async (merchandiser, { name, price }: { name: string; price: string }) => {
      await merchandiser.open(CatalogManagementPage);
      await merchandiser.fill(UI.by.label(`Price of ${name}`, { exact: true }), price);
      await merchandiser.click(UI.by.role('button', { name: `Save the price of ${name}` }));
    },
  },
});
