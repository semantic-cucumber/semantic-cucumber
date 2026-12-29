import { changePrice, createProduct, putNewProductOnSale, takeOffSale } from '../semantics/domains/catalog-management/use-cases';
import { Given, Then, UI, When, within } from '@semantic-cucumber/cucumber';
import { CatalogManagementPage } from '../semantics/pages/catalog-management.page';
import { catalog } from '../semantics/systems/catalog';
import { centsOf } from './euros';

const product = (sku: string, name: string, price: string, status: string) => ({ sku, name, category: 'lamps', price: centsOf(price), status });

Given.Fact('catalog records {sku:string} named {name:string} at {price:string} as a draft').applyIn(catalog.createProduct, (createProduct, { sku, name, price }) =>
  createProduct.succeedsWith(201, product(sku, name, price, 'DRAFT')),
);
Given.Fact('catalog publishes {sku:string} named {name:string} at {price:string}').applyIn(catalog.publishProduct, (publishProduct, { sku, name, price }) =>
  publishProduct.whenParams({ sku }).succeedsWith(200, product(sku, name, price, 'ON_SALE')),
);
Given.Fact('catalog withdraws {sku:string} named {name:string} at {price:string}').applyIn(catalog.withdrawProduct, (withdrawProduct, { sku, name, price }) =>
  withdrawProduct.whenParams({ sku }).succeedsWith(200, product(sku, name, price, 'WITHDRAWN')),
);
Given.Fact('catalog reprices {sku:string} named {name:string} at {price:string}').applyIn(catalog.repriceProduct, (repriceProduct, { sku, name, price }) =>
  repriceProduct.whenParams({ sku }).succeedsWith(200, product(sku, name, price, 'ON_SALE')),
);

When.ActorPerforms('the {customer} creates {sku:string} named {name:string} at {price:string}', ({ customer, sku, name, price }) =>
  customer.performs(createProduct, { product: { sku, name, price } }),
);
When.ActorPerforms('the {customer} puts a new product {sku:string} named {name:string} at {price:string} on sale', ({ customer, sku, name, price }) =>
  customer.performs(putNewProductOnSale, { product: { sku, name, price } }),
);
When.ActorPerforms('the {customer} takes {name:string} off sale', 'by dragging it to Withdrawn', ({ customer, name }) => customer.performs(takeOffSale.by('byDragging'), { name }))
  .via('by unticking On sale', ({ customer, name }) => customer.performs(takeOffSale.by('byUnticking'), { name }));
When.ActorPerforms('the {customer} changes the price of {name:string} to {price:string}', ({ customer, name, price }) => customer.performs(changePrice, { name, price }));

Then.Fact('the board shows {name:string} {state:string} at {price:string}').shown(CatalogManagementPage.products, within('5s'), (rows, { name, state, price }) =>
  rows.should.contain({ name, state, price }),
);

Then.Fact('catalog received the product {sku:string} named {name:string}').requested(catalog.createProduct, within('5s'), (calls, { sku, name }) =>
  calls.should.contain({ body: { sku, name } }),
);
Then.Fact('catalog was asked to publish {sku:string}').requested(catalog.publishProduct, within('5s'), (calls, { sku }) => calls.should.contain({ params: { sku } }));
Then.Fact('catalog was asked to withdraw {sku:string}').requested(catalog.withdrawProduct, within('5s'), (calls, { sku }) => calls.should.contain({ params: { sku } }));
Then.Fact('catalog was asked to reprice {sku:string} at {price:int} cents').requested(catalog.repriceProduct, within('5s'), (calls, { sku, price }) =>
  calls.should.contain({ params: { sku }, body: { price } }),
);
