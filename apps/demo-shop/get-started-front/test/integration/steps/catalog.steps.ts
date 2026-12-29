import { Given, Then, When, within } from '@semantic-cucumber/cucumber';

import { ProductsPage } from '../semantics/pages/products.page';
import { catalog } from '../semantics/systems/catalog';
import { browseCatalog } from '../semantics/use-cases';

Given.Fact('catalog sells in {category:string}:').applyIn(catalog.productsInCategory, (productsInCategory, { category, table }) =>
  productsInCategory
    .whenParams({ category })
    .succeedsWith(200, table.hashes().map((row) => ({ sku: row['sku'], name: row['name'], category, price: Number(row['price']) }))),
);

When.ActorPerforms('a/the {actor} browses the catalog', ({ actor }) => actor.performs(browseCatalog));

Then.Fact('the catalog lists:').shown(ProductsPage.products, within('5s'), (rows, { table }) => rows.should.contain(table));
