import { addToCart } from '../semantics/domains/cart/use-cases';
import { Given, once, Then, throughout, UI, When, within } from '@semantic-cucumber/cucumber';
import { CatalogPage } from '../semantics/pages/catalog.page';
import { ProductPage } from '../semantics/pages/product.page';
import { catalog } from '../semantics/systems/catalog';
import { throughTab } from './through-tabs';
import { centsOf } from './euros';
import { shopPhotosOf } from './shop-photos';

// A photo column says which photo catalog gives, an empty cell none; without the column, the shop's own photos.
const photoOf = (cell: string | undefined, sku: string): { image?: string; images?: string[] } =>
  cell === undefined ? shopPhotosOf(sku) : cell ? { image: cell } : {};


Given.Fact('catalog sells in {category:string}:').applyIn(catalog.productsInCategory, (productsInCategory, { category, table }) =>
  productsInCategory.whenParams({ category }).succeedsWith(200, table.hashes().map((row) => ({ sku: row['sku'], name: row['name'], category, price: centsOf(row['price'] ?? '0'), ...photoOf(row['photo'], row['sku'] ?? '') }))),
);
Given.Fact('catalog cannot list {category:string}').applyIn(catalog.productsInCategory, (productsInCategory, { category }) =>
  productsInCategory.whenParams({ category }).failsWith(503, { error: 'A partner is unavailable' }),
);
Given.Fact('catalog sells {sku:string} named {name:string} at {price:string}').applyIn(catalog.productBySku, (productBySku, { sku, name, price }) =>
  productBySku.whenParams({ sku }).succeedsWith(200, { sku, name, category: 'lamps', price: centsOf(price), ...shopPhotosOf(sku) }),
);
Given.Fact('catalog sells {sku:string} named {name:string} at {price:string} with the photo {photo:string}').applyIn(catalog.productBySku, (productBySku, { sku, name, price, photo }) =>
  productBySku.whenParams({ sku }).succeedsWith(200, { sku, name, category: 'lamps', price: centsOf(price), image: photo }),
);
Given.Fact('catalog no longer sells {sku:string}').applyIn(catalog.productBySku, (productBySku, { sku }) =>
  productBySku.whenParams({ sku }).failsWith(404, { error: 'Not on sale' }),
);

When.ActorInteractsWithUI('a/the {actor} opens the catalog', 'the address', ({ actor }) => actor.navigate('/products'))
  .via('the Catalog tab', throughTab('Catalog', 'actor'));
When.ActorInteractsWithUI('the {actor} chooses the category {label:string}', ({ actor, label }) => actor.choose(CatalogPage.category, label));
When.ActorInteractsWithUI('the {actor} retries loading the catalog', ({ actor }) => actor.click(CatalogPage.retry));
When.ActorInteractsWithUI('the {actor} searches for {term:string}', ({ actor, term }) => actor.fill(CatalogPage.search, term));
When.ActorInteractsWithUI('the {actor} clears the search', ({ actor }) => actor.clear(CatalogPage.search));
When.ActorInteractsWithUI('the {actor} picks the suggestion {name:string}', ({ actor, name }) => actor.click(UI.by.role('option', { name })));
When.ActorPerforms('the {actor} adds {name:string} to their cart from the catalog', ({ actor, name }) => actor.performs(addToCart.by('fromCatalog'), { name }));

When.ActorInteractsWithUI('a/the {actor} opens the product {sku:string}', ({ actor, sku }) => actor.navigate(`/products/${sku}`));
When.ActorInteractsWithUI('the {actor} hovers the price details', ({ actor }) => actor.hover(ProductPage.priceDetails));
When.ActorPerforms('a/the {actor} adds {sku:string} to their cart from its page', ({ actor, sku }) => actor.performs(addToCart.by('fromProduct'), { sku }));

Then.Fact('the catalog lists:').shown(CatalogPage.products, within('5s'), (rows, { table }) => rows.should.contain(table));
Then.Fact('the catalog lists {name:string}').shown(CatalogPage.products, within('5s'), (rows, { name }) => rows.should.contain({ name }));
Then.Fact('the catalog shows the photos:').shown(CatalogPage.photos, within('5s'), (rows, { table }) => rows.should.contain(table));
Then.Fact('the catalog shows {name:string} without a photo').shown(CatalogPage.photos, within('5s'), (rows, { name }) =>
  rows.should.contain({ name, photo: '' }),
);
Then.Fact('the product sheet shows the photo {photo:string}').shown(ProductPage.photo, within('5s'), (rows, { photo }) => rows.should.contain({ photo }));
Then.Fact('the catalog failed to load').shown(CatalogPage.loadError, within('5s'));

Then.Fact('the suggestions are:').shown(CatalogPage.suggestions, within('5s'), (rows, { table }) =>
  rows.should.containExactly(table.hashes().map((row) => ({ text: row['name'] ?? '' }))),
);
Then.Fact('no suggestion is shown').shown(CatalogPage.suggestions, throughout('500ms'), (rows) => rows.should.beEmpty());

Then.Fact('the product sheet shows {name:string} at {price:string}').shown(ProductPage.product, within('5s'), (rows, { name, price }) =>
  rows.should.contain({ name, price }),
);
Then.Fact('a hint reads {text:string}').shown(ProductPage.priceTooltip, within('5s'), (rows, { text }) => rows.should.contain({ text }));

// A query is read from the operation's journal: the call shows where the data came from.
Then.Fact('catalog was asked for the products of {category:string}').requested(catalog.productsInCategory, within('5s'), (calls, { category }) =>
  calls.should.contain({ params: { category } }),
);
Then.Fact('catalog was asked for the product {sku:string}').requested(catalog.productBySku, within('5s'), (calls, { sku }) =>
  calls.should.contain({ params: { sku } }),
);

Given.Fact('catalog sells {sku:string} named {name:string} at {price:string} with the photos:').applyIn(catalog.productBySku, (productBySku, { sku, name, price, table }) => {
  const images = table.raw().map(([photo]) => photo ?? '');
  return productBySku.whenParams({ sku }).succeedsWith(200, { sku, name, category: 'lamps', price: centsOf(price), image: images[0], images });
});
Given.Fact('catalog sells {sku:string} named {name:string} at {price:string}, described as {description:string}').applyIn(catalog.productBySku, (productBySku, { sku, name, price, description }) =>
  productBySku.whenParams({ sku }).succeedsWith(200, { sku, name, category: 'lamps', price: centsOf(price), description, ...shopPhotosOf(sku) }),
);

When.ActorInteractsWithUI('the {actor} looks at photo {index:int}', ({ actor, index }) => actor.click(UI.by.role('button', { name: `Show photo ${index}` })));

Then.Fact('the gallery offers {count:int} photos').shown(ProductPage.thumbnails, within('5s'), (rows, { count }) => rows.should.haveCount(count));
Then.Fact('the gallery has no thumbnail').shown(ProductPage.thumbnails, once.shown(ProductPage.product), (rows) => rows.should.beEmpty());
Then.Fact('the product sheet reads {text:string}').shown(ProductPage.description, within('5s'), (rows, { text }) => rows.should.contain({ text }));
Then.Fact('the page suggests:').shown(ProductPage.related, within('5s'), (rows, { table }) => rows.should.contain(table));
Then.Fact('the page suggests nothing').shown(ProductPage.related, throughout('500ms'), (rows) => rows.should.beEmpty());
Then.Fact('the thumbnail of photo {index:int} is the one marked as shown').shown(ProductPage.thumbnails, within('5s'), (rows, { index }) => {
  rows.slice(index - 1, index).should.contain({ shown: true });
  rows.where({ shown: true }).should.haveCount(1);
});

// The photo link is hidden from assistive technologies (the name is the accessible link): it is found by its address.
When.ActorInteractsWithUI('the {actor} clicks the photo of {sku:string}', ({ actor, sku }) => actor.click(UI.by.css(`a.photo-link[href="/products/${sku}"]`)));
Then.UI.RouteIs('the visitor lands on a product page', ProductPage, within('5s'));
